// Idle Phase-1 scaffold. Future: serve HYG catalog slices, observer presets.
import express from "express";

const app = express();
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "relativity-atlas" }));

const port = process.env.PORT ?? 8787;
app.listen(port, () => console.log(`relativity-atlas server on :${port}`));
