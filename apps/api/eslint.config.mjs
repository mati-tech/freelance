import tseslint from "typescript-eslint";
export default tseslint.config(
  ...tseslint.configs.recommended,
  { ignores: ["dist/**", "node_modules/**"] },
  { files: ["src/**/*.ts"], rules: { "no-debugger": "error", "no-duplicate-imports": "error", "no-unreachable": "error" } },
);
