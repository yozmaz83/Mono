import { defineRailway, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const data = volume("neon-game-data", {
    region: "us-west2",
    sizeMB: 1024,
  });

  const web = service("neon-monopoly", {
    build: "pnpm run build",
    start: "node server.js",
    healthcheck: "/health",
    healthcheckTimeout: 30,
    replicas: { "us-west2": 1 },
    volumeMounts: {
      "/app/data": data,
    },
    env: {
      NODE_ENV: "production",
      DATA_DIR: "/app/data",
    },
  });

  return project("neon-monopoly", {
    resources: [web, data],
  });
});
