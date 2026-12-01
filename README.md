# Railway setup

This project uses Railway Infrastructure as Code (`railway.ts`), the current project-level configuration format.

1. Install Node.js 22+, pnpm 11+, and the Railway CLI 5.42.1+.
2. Install the infrastructure authoring dependency with `pnpm install`.
3. Run `railway login`, then `railway link` from this project directory.
4. Review `railway config plan` before applying it. The included configuration creates one service and a 1 GB persistent volume in `us-west2`.
5. Run `railway config apply`, then connect the new service to the GitHub repository in Railway and deploy it.

Change the volume and service region together in `railway.ts` if another region is a better fit. `railway config apply` provisions infrastructure in the linked Railway environment; review its plan before applying.
