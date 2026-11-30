/**
 * @ymjin/gongbang — admin-console integration contract.
 *
 * - `@ymjin/gongbang/agent`    service side: key-scoped guard/route, response envelope, standard endpoints
 * - `@ymjin/gongbang/lambda`   API Gateway (REST v1 / HTTP v2) adapter for Fetch handlers
 * - `@ymjin/gongbang/client`   console side: typed client with failure reasons and labels
 * - `@ymjin/gongbang/contract` contract test runner for a deployed or local service
 */
export * from "./agent/index.js";
export * from "./lambda/index.js";
export * from "./client/index.js";
export * from "./contract/index.js";
