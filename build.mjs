import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { readGala } from "../lib/agenda.mjs";

const { html, agenda } = await readGala();
const root = new URL("../", import.meta.url);
const output = new URL("dist/", root);
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(new URL("index.html", output), html),
  writeFile(new URL("agenda.json", output), JSON.stringify(agenda)),
  ...["admin.html", "admin.css", "admin.js"].map(file =>
    copyFile(new URL("web/" + file, root), new URL(file, output))),
]);
