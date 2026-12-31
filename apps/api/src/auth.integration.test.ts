import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const databaseConfigured = Boolean(process.env.TEST_DATABASE_URL);
const testSecret = "ci-only-secret-for-tests-32-characters-min";
const frontendOrigin = "http://localhost:3000";
const password = "Freelance-Test-Password-123!";

describe.skipIf(!databaseConfigured)("authentication, jobs and proposals integration", () => {
  const app = createApp({
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_DATABASE_URL: process.env.AUTH_DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || testSecret,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL || "http://localhost:4000",
    FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS || frontendOrigin,
  });

  async function signUp(name: string): Promise<string> {
    const response = await app.request("http://localhost:4000/api/auth/sign-up/email", {
      method: "POST",
      headers: { Origin: frontendOrigin, "Content-Type": "application/json" },
      body: JSON.stringify({ name, email: `test-${randomUUID()}@example.test`, password }),
    });
    expect(response.status).toBe(200);
    const headersWithCookies = response.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = headersWithCookies.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
    const cookie = setCookies.map((value) => value.split(";")[0])
      .find((value) => value.includes("session_token="));
    expect(cookie).toBeTruthy();
    return cookie ?? "";
  }

  beforeAll(async () => {
    const health = await app.request("/health");
    expect(health.status).toBe(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it("authenticates users, protects profiles, publishes jobs, and enforces proposal decisions", async () => {
    const freelancerCookie = await signUp("Integration Freelancer");
    const freelancerHeaders = {
      Origin: frontendOrigin,
      Cookie: freelancerCookie,
      "Content-Type": "application/json",
    };

    const freelancerProfile = await app.request("http://localhost:4000/api/profiles", {
      method: "POST",
      headers: freelancerHeaders,
      body: JSON.stringify({ kind: "freelancer", displayName: "Integration Freelancer" }),
    });
    expect(freelancerProfile.status).toBe(201);

    const profileTamper = await app.request("http://localhost:4000/api/profiles/me", {
      method: "PATCH",
      headers: freelancerHeaders,
      body: JSON.stringify({ kind: "client" }),
    });
    expect(profileTamper.status).toBe(400);

    const profileUpdate = await app.request("http://localhost:4000/api/profiles/me", {
      method: "PATCH",
      headers: freelancerHeaders,
      body: JSON.stringify({
        displayName: "Updated Integration Freelancer",
        headline: "Independent engineer",
        hourlyRateMinor: 8500,
        currency: "EUR",
        visibility: "private",
      }),
    });
    expect(profileUpdate.status).toBe(200);
    const updatedProfile = await profileUpdate.json() as { profile: { display_name: string; kind: string } };
    expect(updatedProfile.profile.display_name).toBe("Updated Integration Freelancer");
    expect(updatedProfile.profile.kind).toBe("freelancer");

    const freelancerCannotPost = await app.request("http://localhost:4000/api/jobs", {
      method: "POST",
      headers: freelancerHeaders,
      body: JSON.stringify({
        title: "A client-only job",
        description: "This job should only be created by a client profile.",
      }),
    });
    expect(freelancerCannotPost.status).toBe(403);

    const clientCookie = await signUp("Integration Client");
    const clientHeaders = {
      Origin: frontendOrigin,
      Cookie: clientCookie,
      "Content-Type": "application/json",
    };
    const clientProfile = await app.request("http://localhost:4000/api/profiles", {
      method: "POST",
      headers: clientHeaders,
      body: JSON.stringify({ kind: "client", displayName: "Integration Client" }),
    });
    expect(clientProfile.status).toBe(201);

    const jobCreated = await app.request("http://localhost:4000/api/jobs", {
      method: "POST",
      headers: clientHeaders,
      body: JSON.stringify({
        title: "Build a small marketplace dashboard",
        description: "We need an experienced engineer to build a clean dashboard and deliver tested responsive pages.",
        budgetMinMinor: 100000,
        budgetMaxMinor: 150000,
        currency: "EUR",
      }),
    });
    expect(jobCreated.status).toBe(201);
    const createdJob = await jobCreated.json() as { job: { id: string; status: string } };
    const jobId = createdJob.job.id;
    expect(createdJob.job.status).toBe("draft");

    const draftSearch = await app.request("http://localhost:4000/api/jobs");
    const draftSearchBody = await draftSearch.json() as { jobs: Array<{ id: string }> };
    expect(draftSearchBody.jobs.some((job) => job.id === jobId)).toBe(false);

    const jobPublish = await app.request(`http://localhost:4000/api/jobs/${jobId}`, {
      method: "PATCH",
      headers: clientHeaders,
      body: JSON.stringify({ status: "published" }),
    });
    expect(jobPublish.status).toBe(200);

    const invalidJobTransition = await app.request(`http://localhost:4000/api/jobs/${jobId}`, {
      method: "PATCH",
      headers: clientHeaders,
      body: JSON.stringify({ status: "filled" }),
    });
    expect(invalidJobTransition.status).toBe(400);

    const proposalCreated = await app.request(`http://localhost:4000/api/jobs/${jobId}/proposals`, {
      method: "POST",
      headers: freelancerHeaders,
      body: JSON.stringify({
        coverLetter: "I have built similar products and can deliver the dashboard with reliable tests and clear communication.",
        proposedAmountMinor: 125000,
        currency: "EUR",
      }),
    });
    expect(proposalCreated.status).toBe(201);
    const createdProposal = await proposalCreated.json() as { proposal: { id: string; status: string } };
    const proposalId = createdProposal.proposal.id;
    expect(createdProposal.proposal.status).toBe("submitted");

    const duplicateProposal = await app.request(`http://localhost:4000/api/jobs/${jobId}/proposals`, {
      method: "POST",
      headers: freelancerHeaders,
      body: JSON.stringify({
        coverLetter: "I would like to submit a second proposal for this same job.",
        proposedAmountMinor: 125000,
        currency: "EUR",
      }),
    });
    expect(duplicateProposal.status).toBe(409);

    const freelancerProposalsBeforeDecision = await app.request("http://localhost:4000/api/proposals/mine", { headers: freelancerHeaders });
    expect(freelancerProposalsBeforeDecision.status).toBe(200);

    const freelancerCannotAccept = await app.request(`http://localhost:4000/api/proposals/${proposalId}`, {
      method: "PATCH",
      headers: freelancerHeaders,
      body: JSON.stringify({ status: "accepted" }),
    });
    expect(freelancerCannotAccept.status).toBe(409);

    const clientProposals = await app.request(`http://localhost:4000/api/jobs/${jobId}/proposals`, {
      headers: clientHeaders,
    });
    expect(clientProposals.status).toBe(200);
    const clientProposalsBody = await clientProposals.json() as { proposals: Array<{ id: string; freelancer_name: string | null }> };
    expect(clientProposalsBody.proposals).toHaveLength(1);
    expect(clientProposalsBody.proposals[0].freelancer_name).toBe("Updated Integration Freelancer");

    const clientAccepts = await app.request(`http://localhost:4000/api/proposals/${proposalId}`, {
      method: "PATCH",
      headers: clientHeaders,
      body: JSON.stringify({ status: "accepted" }),
    });
    expect(clientAccepts.status).toBe(200);

    const publicJobsAfterAcceptance = await app.request("http://localhost:4000/api/jobs");
    const publicJobsBody = await publicJobsAfterAcceptance.json() as { jobs: Array<{ id: string }> };
    expect(publicJobsBody.jobs.some((job) => job.id === jobId)).toBe(false);

    const filledJobDetail = await app.request(`http://localhost:4000/api/jobs/${jobId}`, { headers: freelancerHeaders });
    expect(filledJobDetail.status).toBe(200);

    const clientJobs = await app.request("http://localhost:4000/api/jobs/mine", {
      headers: clientHeaders,
    });
    const clientJobsBody = await clientJobs.json() as { jobs: Array<{ id: string; status: string }> };
    expect(clientJobsBody.jobs.find((job) => job.id === jobId)?.status).toBe("filled");

    const freelancerProposals = await app.request("http://localhost:4000/api/proposals/mine", {
      headers: freelancerHeaders,
    });
    const freelancerProposalsBody = await freelancerProposals.json() as { proposals: Array<{ id: string; status: string }> };
    expect(freelancerProposalsBody.proposals.find((proposal) => proposal.id === proposalId)?.status).toBe("accepted");

    const contractCreated = await app.request(`http://localhost:4000/api/contracts/from-proposal/${proposalId}`, {
      method: "POST", headers: clientHeaders,
    });
    expect(contractCreated.status).toBe(201);
    const createdContractBody = await contractCreated.json() as { contract: { id: string; status: string } };
    const contractId = createdContractBody.contract.id;
    expect(createdContractBody.contract.status).toBe("pending");

    const duplicateContract = await app.request(`http://localhost:4000/api/contracts/from-proposal/${proposalId}`, {
      method: "POST", headers: clientHeaders,
    });
    expect(duplicateContract.status).toBe(409);
    const clientCannotAccept = await app.request(`http://localhost:4000/api/contracts/${contractId}/accept`, {
      method: "POST", headers: clientHeaders,
    });
    expect(clientCannotAccept.status).toBe(403);
    const freelancerAccepts = await app.request(`http://localhost:4000/api/contracts/${contractId}/accept`, {
      method: "POST", headers: freelancerHeaders,
    });
    expect(freelancerAccepts.status).toBe(200);
    expect(((await freelancerAccepts.json()) as { contract: { status: string } }).contract.status).toBe("active");

    const prematureReview = await app.request(`http://localhost:4000/api/contracts/${contractId}/reviews`, {
      method: "POST", headers: clientHeaders, body: JSON.stringify({ rating: 5, comment: "Excellent" }),
    });
    expect(prematureReview.status).toBe(404);

    const clientConfirms = await app.request(`http://localhost:4000/api/contracts/${contractId}/confirm-completion`, {
      method: "POST", headers: clientHeaders,
    });
    expect(clientConfirms.status).toBe(200);
    expect(((await clientConfirms.json()) as { contract: { status: string } }).contract.status).toBe("active");
    const freelancerConfirms = await app.request(`http://localhost:4000/api/contracts/${contractId}/confirm-completion`, {
      method: "POST", headers: freelancerHeaders,
    });
    expect(freelancerConfirms.status).toBe(200);
    expect(((await freelancerConfirms.json()) as { contract: { status: string } }).contract.status).toBe("completed");

    const clientReview = await app.request(`http://localhost:4000/api/contracts/${contractId}/reviews`, {
      method: "POST", headers: clientHeaders,
      body: JSON.stringify({ rating: 5, comment: "Excellent delivery and communication." }),
    });
    expect(clientReview.status).toBe(201);
    const freelancerReview = await app.request(`http://localhost:4000/api/contracts/${contractId}/reviews`, {
      method: "POST", headers: freelancerHeaders,
      body: JSON.stringify({ rating: 4, comment: "Clear requirements and prompt feedback." }),
    });
    expect(freelancerReview.status).toBe(201);
    const duplicateReview = await app.request(`http://localhost:4000/api/contracts/${contractId}/reviews`, {
      method: "POST", headers: clientHeaders, body: JSON.stringify({ rating: 5 }),
    });
    expect(duplicateReview.status).toBe(409);

    const clientSignout = await app.request("http://localhost:4000/api/auth/sign-out", {
      method: "POST",
      headers: clientHeaders,
    });
    const freelancerSignout = await app.request("http://localhost:4000/api/auth/sign-out", {
      method: "POST",
      headers: freelancerHeaders,
    });
    expect(clientSignout.status).toBe(200);
    expect(freelancerSignout.status).toBe(200);

    const afterSignout = await app.request("http://localhost:4000/api/profiles/me", {
      headers: freelancerHeaders,
    });
    expect(afterSignout.status).toBe(401);
  });
});
