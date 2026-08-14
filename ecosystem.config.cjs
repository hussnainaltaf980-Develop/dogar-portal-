// PM2 config for local sandbox preview of the Dogar OEP Portal.
// Serves the built SPA + Hono API worker via wrangler pages dev, with the
// D1 binding "DB" provided by wrangler.jsonc. The working directory is derived
// from this file so the packaged project can run from any extracted path.
module.exports = {
  apps: [
    {
      name: "dogar-oep",
      script: "npx",
      args: "wrangler pages dev dist --local --ip 0.0.0.0 --port 3000",
      cwd: __dirname,
      env: { NODE_ENV: "development" },
      watch: false,
      instances: 1,
      exec_mode: "fork",
      autorestart: false,
    },
  ],
};
