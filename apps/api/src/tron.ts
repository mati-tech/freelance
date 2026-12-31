import { createHash } from "node:crypto";

export const TRON_TESTNET = "nile" as const;
export const TRON_NILE_BASE_URL = "https://nile.trongrid.io";
export const TRC20_TRANSFER_TOPIC =
  "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export type AllowedTronToken = {
  symbol: string;
  contractAddress: string;
  decimals: number;
};

export type TronTransferIntent = {
  network: "tron";
  networkEnvironment: typeof TRON_TESTNET;
  assetCode: string;
  tokenContract: string;
  destinationAddress: string;
  amountAtomic: string;
};

export type TronLog = {
  address?: string;
  topics?: string[];
  data?: string;
};

export type SolidifiedTransactionInfo = {
  id?: string;
  result?: string;
  receipt?: { result?: string };
  blockNumber?: number;
  log?: TronLog[];
  Error?: string;
};

export type VerifiedTrc20Transfer = {
  transactionHash: string;
  eventIndex: number;
  tokenContract: string;
  fromAddress: string;
  toAddress: string;
  amountAtomic: string;
  blockNumber: number;
  networkEnvironment: typeof TRON_TESTNET;
};

export class TronGridError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "TronGridError";
  }
}

function sha256(value: Buffer): Buffer {
  return createHash("sha256").update(value).digest();
}

function base58Encode(bytes: Buffer): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = BigInt("0x" + (bytes.toString("hex") || "0"));
  let output = "";
  while (value > 0n) {
    const remainder = Number(value % 58n);
    output = alphabet[remainder] + output;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    output = "1" + output;
  }
  return output || "1";
}

function base58Decode(value: string): Buffer {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let decoded = 0n;
  for (const character of value) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) throw new Error("invalid_base58_address");
    decoded = decoded * 58n + BigInt(digit);
  }
  let hex = decoded.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const significant = hex === "00" ? Buffer.alloc(0) : Buffer.from(hex, "hex");
  let leadingZeroes = 0;
  for (const character of value) {
    if (character !== "1") break;
    leadingZeroes += 1;
  }
  return Buffer.concat([Buffer.alloc(leadingZeroes), significant]);
}

function withBase58Checksum(payload: Buffer): string {
  const checksum = sha256(sha256(payload)).subarray(0, 4);
  return base58Encode(Buffer.concat([payload, checksum]));
}

export function tronAddressToHex(address: string): string {
  const value = address.trim();
  if (value.startsWith("T")) {
    const decoded = base58Decode(value);
    if (decoded.length !== 25) throw new Error("invalid_tron_address_length");
    const payload = decoded.subarray(0, 21);
    const checksum = decoded.subarray(21);
    if (!sha256(sha256(payload)).subarray(0, 4).equals(checksum)) {
      throw new Error("invalid_tron_address_checksum");
    }
    if (payload[0] !== 0x41) throw new Error("invalid_tron_address_prefix");
    return payload.toString("hex").toLowerCase();
  }

  const hex = value.replace(/^0x/i, "").toLowerCase();
  if (/^[0-9a-f]{40}$/.test(hex)) return "41" + hex;
  if (/^41[0-9a-f]{40}$/.test(hex)) return hex;
  throw new Error("invalid_tron_address");
}

export function tronAddressFromTopic(topic: string): string {
  const value = topic.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(value) || !/^0{24}/.test(value)) {
    throw new Error("invalid_trc20_address_topic");
  }
  const payload = Buffer.from("41" + value.slice(-40), "hex");
  return withBase58Checksum(payload);
}

export function parseTronTokenAllowlist(raw: string | undefined): AllowedTronToken[] {
  if (!raw?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("TRON_TOKEN_ALLOWLIST must be valid JSON");
  }
  if (!Array.isArray(parsed)) throw new Error("TRON_TOKEN_ALLOWLIST must be a JSON array");

  const tokens = parsed.map((entry): AllowedTronToken => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new Error("invalid_tron_token_allowlist_entry");
    }
    const token = entry as Record<string, unknown>;
    if (typeof token.symbol !== "string" || !/^[A-Z0-9]{2,16}$/.test(token.symbol)
      || typeof token.contractAddress !== "string"
      || typeof token.decimals !== "number" || !Number.isInteger(token.decimals)
      || token.decimals < 0 || token.decimals > 36) {
      throw new Error("invalid_tron_token_allowlist_entry");
    }
    tronAddressToHex(token.contractAddress);
    return {
      symbol: token.symbol,
      contractAddress: token.contractAddress,
      decimals: token.decimals,
    };
  });

  const addresses = new Set<string>();
  for (const token of tokens) {
    const address = tronAddressToHex(token.contractAddress);
    if (addresses.has(address)) throw new Error("duplicate_tron_token_contract");
    addresses.add(address);
  }
  return tokens;
}

export class TronGridClient {
  constructor(
    private readonly apiKey?: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async getSolidifiedBlockNumber(): Promise<number> {
    let response: Response;
    try {
      response = await this.fetchImpl(
        TRON_NILE_BASE_URL + "/walletsolidity/getnowblock",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(this.apiKey ? { "TRON-PRO-API-KEY": this.apiKey } : {}),
          },
          body: "{}",
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw new TronGridError("tron_provider_unavailable", true);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new TronGridError("tron_provider_temporarily_unavailable", true);
    }
    if (!response.ok) throw new TronGridError("tron_provider_request_failed", false);
    const body: unknown = await response.json().catch(() => null);
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new TronGridError("invalid_tron_provider_response", true);
    }
    const header = (body as { block_header?: { raw_data?: { number?: unknown } } }).block_header;
    const blockNumber = header?.raw_data?.number;
    if (typeof blockNumber !== "number" || !Number.isSafeInteger(blockNumber) || blockNumber < 1) {
      throw new TronGridError("invalid_solidified_block_height", true);
    }
    return blockNumber;
  }

  async getSolidifiedTransactionInfo(transactionHash: string): Promise<SolidifiedTransactionInfo | null> {
    if (!/^[0-9a-fA-F]{64}$/.test(transactionHash)) {
      throw new TronGridError("invalid_transaction_hash", false);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(
        TRON_NILE_BASE_URL + "/walletsolidity/gettransactioninfobyid",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(this.apiKey ? { "TRON-PRO-API-KEY": this.apiKey } : {}),
          },
          body: JSON.stringify({ value: transactionHash.toLowerCase(), visible: true }),
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw new TronGridError("tron_provider_unavailable", true);
    }

    if (response.status === 404) return null;
    if (response.status === 429 || response.status >= 500) {
      throw new TronGridError("tron_provider_temporarily_unavailable", true);
    }
    if (!response.ok) throw new TronGridError("tron_provider_request_failed", false);

    const body: unknown = await response.json().catch(() => null);
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new TronGridError("invalid_tron_provider_response", true);
    }
    const info = body as SolidifiedTransactionInfo;
    if (info.Error) throw new TronGridError("tron_provider_returned_error", true);
    if (!info.id) return null;
    return info;
  }
}

export function verifySolidifiedTrc20Transfer(
  transactionHash: string,
  info: SolidifiedTransactionInfo | null,
  intent: TronTransferIntent,
  allowlist: AllowedTronToken[],
): VerifiedTrc20Transfer | null {
  if (intent.network !== "tron" || intent.networkEnvironment !== TRON_TESTNET) {
    throw new Error("unsupported_tron_network");
  }
  const allowedToken = allowlist.find((token) =>
    token.symbol === intent.assetCode
    && tronAddressToHex(token.contractAddress) === tronAddressToHex(intent.tokenContract));
  if (!allowedToken) throw new Error("token_not_allowlisted");
  if (!/^[0-9a-fA-F]{64}$/.test(transactionHash)) throw new Error("invalid_transaction_hash");
  if (!/^\d+$/.test(intent.amountAtomic)) throw new Error("invalid_expected_amount");
  if (!info) return null;
  if (info.id?.toLowerCase() !== transactionHash.toLowerCase()) {
    throw new Error("transaction_hash_mismatch");
  }
  if (info.result === "FAILED" || info.receipt?.result !== "SUCCESS") {
    throw new Error("transaction_execution_failed");
  }
  if (!Number.isSafeInteger(info.blockNumber) || (info.blockNumber ?? 0) < 1) {
    throw new Error("transaction_not_solidified");
  }

  const tokenHex = tronAddressToHex(intent.tokenContract);
  const destinationHex = tronAddressToHex(intent.destinationAddress);
  const expectedAmount = BigInt(intent.amountAtomic);
  if (expectedAmount <= 0n) throw new Error("invalid_expected_amount");

  const matches: VerifiedTrc20Transfer[] = [];
  for (const [eventIndex, log] of (info.log ?? []).entries()) {
    if (typeof log.address !== "string" || !Array.isArray(log.topics) || log.topics.length < 3
      || typeof log.data !== "string") continue;
    let logAddress: string;
    let fromAddress: string;
    let toAddress: string;
    try {
      logAddress = tronAddressToHex(log.address);
      if (log.topics[0]?.replace(/^0x/i, "").toLowerCase() !== TRC20_TRANSFER_TOPIC) continue;
      fromAddress = tronAddressFromTopic(log.topics[1] ?? "");
      toAddress = tronAddressFromTopic(log.topics[2] ?? "");
    } catch {
      continue;
    }
    const data = log.data.replace(/^0x/i, "");
    if (logAddress !== tokenHex || !/^[0-9a-fA-F]{64}$/.test(data)) continue;
    const amountAtomic = BigInt("0x" + data).toString();
    if (tronAddressToHex(toAddress) !== destinationHex || BigInt(amountAtomic) !== expectedAmount) continue;

    matches.push({
      transactionHash: transactionHash.toLowerCase(),
      eventIndex,
      tokenContract: intent.tokenContract,
      fromAddress,
      toAddress,
      amountAtomic,
      blockNumber: info.blockNumber as number,
      networkEnvironment: TRON_TESTNET,
    });
  }

  if (matches.length > 1) throw new Error("ambiguous_matching_transfers");
  return matches[0] ?? null;
}
