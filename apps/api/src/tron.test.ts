import { describe, expect, it, vi } from "vitest";
import {
  TRC20_TRANSFER_TOPIC,
  TronGridClient,
  TronGridError,
  parseTronTokenAllowlist,
  tronAddressFromTopic,
  tronAddressToHex,
  verifySolidifiedTrc20Transfer,
  type SolidifiedTransactionInfo,
  type TronTransferIntent,
} from "./tron.js";

const hash = "a".repeat(64);
const tokenTopic = "0000000000000000000000001111111111111111111111111111111111111111";
const fromTopic = "0000000000000000000000002222222222222222222222222222222222222222";
const toTopic = "0000000000000000000000003333333333333333333333333333333333333333";
const tokenAddress = tronAddressFromTopic(tokenTopic);
const fromAddress = tronAddressFromTopic(fromTopic);
const destinationAddress = tronAddressFromTopic(toTopic);
const intent: TronTransferIntent = {
  network: "tron",
  networkEnvironment: "nile",
  assetCode: "TUSD",
  tokenContract: tokenAddress,
  destinationAddress,
  amountAtomic: "1000",
};
const allowlist = [{ symbol: "TUSD", contractAddress: tokenAddress, decimals: 6 }];
const transferLog = {
  address: tokenAddress,
  topics: [TRC20_TRANSFER_TOPIC, fromTopic, toTopic],
  data: "0".repeat(61) + "3e8",
};
const solidifiedInfo: SolidifiedTransactionInfo = {
  id: hash,
  result: "SUCESS",
  receipt: { result: "SUCCESS" },
  blockNumber: 12345,
  log: [transferLog],
};

describe("TRON address and allowlist validation", () => {
  it("round-trips ABI topic addresses through Base58Check", () => {
    expect(tronAddressToHex(tokenAddress)).toBe("41" + "1".repeat(40));
    expect(tronAddressToHex(fromAddress)).toBe("41" + "2".repeat(40));
    expect(tronAddressToHex(destinationAddress)).toBe("41" + "3".repeat(40));
  });

  it("defaults to an empty token allowlist", () => {
    expect(parseTronTokenAllowlist(undefined)).toEqual([]);
    expect(parseTronTokenAllowlist("")).toEqual([]);
  });

  it("parses a validated token allowlist and rejects duplicate contracts", () => {
    expect(parseTronTokenAllowlist(JSON.stringify(allowlist))).toEqual(allowlist);
    expect(() => parseTronTokenAllowlist(JSON.stringify([...allowlist, ...allowlist])))
      .toThrow("duplicate_tron_token_contract");
    expect(() => parseTronTokenAllowlist("{")).toThrow("TRON_TOKEN_ALLOWLIST must be valid JSON");
    expect(() => parseTronTokenAllowlist(JSON.stringify([{ symbol: "TUSD", contractAddress: "not-an-address", decimals: 6 }])))
      .toThrow("invalid_tron_address");
  });
});

describe("solidified TRC-20 transfer verification", () => {
  it("accepts only an exact allowlisted token transfer to the intent destination", () => {
    expect(verifySolidifiedTrc20Transfer(hash, solidifiedInfo, intent, allowlist)).toEqual({
      transactionHash: hash,
      eventIndex: 0,
      tokenContract: tokenAddress,
      fromAddress,
      toAddress: destinationAddress,
      amountAtomic: "1000",
      blockNumber: 12345,
      networkEnvironment: "nile",
    });
  });

  it("returns pending when the transaction has not reached a solidified receipt", () => {
    expect(verifySolidifiedTrc20Transfer(hash, null, intent, allowlist)).toBeNull();
  });

  it("rejects a token that is not allowlisted", () => {
    expect(() => verifySolidifiedTrc20Transfer(hash, solidifiedInfo, intent, []))
      .toThrow("token_not_allowlisted");
  });

  it("rejects failed, mismatched, or non-solidified transaction receipts", () => {
    expect(() => verifySolidifiedTrc20Transfer(hash, { ...solidifiedInfo, receipt: { result: "REVERT" } }, intent, allowlist))
      .toThrow("transaction_execution_failed");
    expect(() => verifySolidifiedTrc20Transfer(hash, { ...solidifiedInfo, id: "b".repeat(64) }, intent, allowlist))
      .toThrow("transaction_hash_mismatch");
    expect(() => verifySolidifiedTrc20Transfer(hash, { ...solidifiedInfo, blockNumber: undefined }, intent, allowlist))
      .toThrow("transaction_not_solidified");
    expect(() => verifySolidifiedTrc20Transfer(hash, { ...solidifiedInfo, result: "FAILED" }, intent, allowlist))
      .toThrow("transaction_execution_failed");
  });

  it("does not accept wrong token contracts, recipients, or amounts", () => {
    expect(verifySolidifiedTrc20Transfer(hash, {
      ...solidifiedInfo,
      log: [{ ...transferLog, address: fromAddress }],
    }, intent, allowlist)).toBeNull();
    expect(verifySolidifiedTrc20Transfer(hash, {
      ...solidifiedInfo,
      log: [{ ...transferLog, topics: [TRC20_TRANSFER_TOPIC, fromTopic, tokenTopic] }],
    }, intent, allowlist)).toBeNull();
    expect(verifySolidifiedTrc20Transfer(hash, {
      ...solidifiedInfo,
      log: [{ ...transferLog, data: "0".repeat(63) + "1" }],
    }, intent, allowlist)).toBeNull();
  });

  it("rejects ambiguous duplicate matching transfer events", () => {
    expect(() => verifySolidifiedTrc20Transfer(hash, {
      ...solidifiedInfo,
      log: [transferLog, transferLog],
    }, intent, allowlist)).toThrow("ambiguous_matching_transfers");
  });

  it("keeps the verifier restricted to Nile", () => {
    expect(() => verifySolidifiedTrc20Transfer(hash, solidifiedInfo, {
      ...intent,
      networkEnvironment: "mainnet" as "nile",
    }, allowlist)).toThrow("unsupported_tron_network");
  });
});

describe("TronGridClient", () => {
  it("queries the solidified receipt endpoint and keeps the API key server-side", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(solidifiedInfo), { status: 200 }));
    const client = new TronGridClient("test-api-key", fetchImpl);
    const result = await client.getSolidifiedTransactionInfo(hash);
    expect(result?.id).toBe(hash);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://nile.trongrid.io/walletsolidity/gettransactioninfobyid",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "TRON-PRO-API-KEY": "test-api-key" }),
        body: JSON.stringify({ value: hash, visible: true }),
      }),
    );
  });

  it("reads the latest solidified block height for confirmation counts", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      block_header: { raw_data: { number: 12345 } },
    }), { status: 200 }));
    const client = new TronGridClient(undefined, fetchImpl);
    await expect(client.getSolidifiedBlockNumber()).resolves.toBe(12345);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://nile.trongrid.io/walletsolidity/getnowblock",
      expect.objectContaining({ method: "POST", body: "{}" }),
    );
  });

  it("returns null for not-yet-solidified transactions", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    const client = new TronGridClient(undefined, fetchImpl);
    await expect(client.getSolidifiedTransactionInfo(hash)).resolves.toBeNull();
  });

  it("classifies rate limits and provider failures as retryable", async () => {
    const rateLimited = new TronGridClient(undefined, vi.fn(async () => new Response("{}", { status: 429 })));
    await expect(rateLimited.getSolidifiedTransactionInfo(hash))
      .rejects.toMatchObject({ name: "TronGridError", retryable: true });

    const failed = new TronGridClient(undefined, vi.fn(async () => new Response("{}", { status: 503 })));
    await expect(failed.getSolidifiedTransactionInfo(hash))
      .rejects.toMatchObject({ name: "TronGridError", retryable: true });
  });

  it("rejects malformed transaction hashes without making a network request", async () => {
    const fetchImpl = vi.fn();
    const client = new TronGridClient(undefined, fetchImpl);
    await expect(client.getSolidifiedTransactionInfo("bad-hash"))
      .rejects.toBeInstanceOf(TronGridError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
