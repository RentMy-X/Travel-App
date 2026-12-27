// Stands in for the web app when the phone app is tried on an emulator: a login page that gives the login cookie, one planned day, and nothing else.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
const day = readFileSync(new URL("../app/src/test/resources/day.json", import.meta.url));
createServer((q, r) => {
  const inside = /travel_rider=abc/.test(q.headers.cookie ?? ""), path = q.url.split("?")[0];
  console.log(q.method, path, inside);
  const html = (s) => { r.setHeader("content-type", "text/html"); r.end(`<meta name="viewport" content="width=device-width">${s}`); };
  if (path === "/login") return html(`<h1>Welcome back</h1><button style="font-size:30px" onclick="document.cookie='travel_rider=abc; path=/; max-age=9999'; location.replace('/')">Let me in</button>`);
  if (!inside) { r.statusCode = 307; r.setHeader("location", "/login"); return r.end(); }
  if (path === "/api/alerts") return r.end(JSON.stringify({ days: [{ id: 2007, trip: "Test trip", day: "Day 1", date: "2027-02-25", title: "Kroonstad to Bloemfontein", facts: "210 km, 2 fuel stops" }] }));
  if (path === "/api/legs/2007/alerts") return r.end(day);
  html("My trips");
}).listen(3000);
