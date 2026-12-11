import { readFile } from "node:fs/promises";

export const galaFile = new URL("../Premios Gaming City - Gala.html", import.meta.url);

export function readAgenda(html) {
  const data = html.match(/<script id="gala-awards" type="application\/json">\s*([\s\S]*?)\s*<\/script>/);
  if (!data) throw new Error("No se encontró la agenda en el HTML de la gala.");
  const awards = JSON.parse(data[1]);
  return [
    { title: "Pantalla inicial", phase: "screen" },
    { title: "Portada", phase: "screen" },
    ...awards.flatMap(({ title, nominees }) => [
      ...(nominees?.length ? [{ title: title.join(" "), phase: "category" }] : []),
      { title: title.join(" "), phase: nominees?.length ? "winner" : "direct" },
    ]),
    { title: "Cierre", phase: "screen" },
  ];
}

export async function readGala() {
  const html = await readFile(galaFile, "utf8");
  return { html, agenda: readAgenda(html) };
}
