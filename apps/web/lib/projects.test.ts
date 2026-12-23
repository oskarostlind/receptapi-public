/**
 * Enhetstester för projektuppgifterna vid registrering (validering, inga DB-anrop).
 * Kör från apps/web:  pnpm test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSafeWebsite, normalizeWebsite, validateProject } from "./projects";

const site = (s: string) => {
  const r = normalizeWebsite(s);
  return r.ok ? r.value : `FEL`;
};

describe("normalizeWebsite", () => {
  it("godtar domäner och gör dem till https-adresser", () => {
    assert.equal(site(""), null);
    assert.equal(site("  minapp.se "), "https://minapp.se");
    assert.equal(site("www.minapp.se/recept?x=1"), "https://www.minapp.se/recept?x=1");
    assert.equal(site("https://MinApp.se/"), "https://minapp.se");
    assert.equal(site("http://minapp.se"), "http://minapp.se");
    assert.equal(site("minapp.se:8080/app"), "https://minapp.se:8080/app");
    assert.equal(site("räksmörgås.se"), "https://xn--rksmrgs-5wao1o.se");
  });

  it("avvisar uppenbart ogiltigt", () => {
    for (const bad of ["javascript:alert(1)", "ftp://minapp.se", "minapp", "localhost", "min app.se", "1.2.3.4", "https://user:pw@minapp.se", "https://-x.se", "data:text/html,hej", "minapp.s", "a".repeat(201) + ".se"]) {
      assert.equal(site(bad), "FEL", bad);
    }
  });

  it("isSafeWebsite länkar bara http(s)", () => {
    assert.equal(isSafeWebsite("https://minapp.se"), true);
    assert.equal(isSafeWebsite("javascript:alert(1)"), false);
    assert.equal(isSafeWebsite(null), false);
  });
});

describe("validateProject", () => {
  const ok = { project_name: "Matplan", website: "matplan.se", description: "En app för veckomenyer åt familjer." };

  it("godtar giltiga uppgifter och städar text", () => {
    const r = validateProject({ ...ok, project_name: "  Mat\tplan  ", description: "  En app för\r\nveckomenyer.\u0007  " });
    assert.deepEqual(r, { ok: true, value: { projectName: "Mat plan", website: "https://matplan.se", description: "En app för\nveckomenyer." } });
    assert.equal(validateProject({ ...ok, website: undefined }).ok, true);
  });

  it("alla fält är frivilliga men har maxlängder", () => {
    assert.deepEqual(validateProject({}), { ok: true, value: null });
    assert.deepEqual(validateProject({ project_name: " ", website: "", description: "  " }), { ok: true, value: null });
    assert.deepEqual(validateProject({ website: "minapp.se" }), { ok: true, value: { projectName: "", website: "https://minapp.se", description: "" } });
    assert.equal(validateProject({ ...ok, description: "kort" }).ok, true);
    assert.equal(validateProject({ ...ok, project_name: "x".repeat(81) }).ok, false);
    assert.equal(validateProject({ ...ok, project_name: "x".repeat(80) }).ok, true);
    assert.equal(validateProject({ ...ok, description: "x".repeat(501) }).ok, false);
    assert.equal(validateProject({ ...ok, description: "x".repeat(500) }).ok, true);
    assert.equal(validateProject({ ...ok, project_name: 5 }).ok, false);
    assert.equal(validateProject({ ...ok, website: 5 }).ok, false);
    assert.equal(validateProject({ ...ok, website: "javascript:alert(1)" }).ok, false);
  });
});
