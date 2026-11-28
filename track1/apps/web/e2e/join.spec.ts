import { expect, test } from "@playwright/test";

/** UX d'arrivée : code à 4 chiffres (curseur prêt, collage, entrée auto) et écran des goûts. */
test.describe("Rejoindre une soirée", () => {
  test("curseur dans la 1re case, collage → entrée automatique", async ({
    page,
    context,
    request,
  }) => {
    const { code } = (await (await request.post("/api/parties", { data: {} })).json()) as {
      code: string;
    };
    expect(code).toMatch(/^\d{4}$/);

    await page.goto("/");
    // le champ du code a le focus dès l'arrivée, et la 1re case est marquée
    await expect(page.locator("#code")).toBeFocused();
    await expect(page.getByTestId("code-box-0")).toHaveClass(/beat-glow/);

    // vrai collage depuis le presse-papiers, avec du texte autour du code
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate((c) => navigator.clipboard.writeText(`Code : ${c}`), code);
    await page.keyboard.press("ControlOrMeta+V");
    await expect(page).toHaveURL(new RegExp(`/join/${code}$`), { timeout: 10_000 });
  });

  test("saisie chiffre par chiffre : rejoint au 4e chiffre, lettres ignorées", async ({
    page,
    request,
  }) => {
    const { code } = (await (await request.post("/api/parties", { data: {} })).json()) as {
      code: string;
    };
    await page.goto("/");
    await page.keyboard.type(`a${code.slice(0, 3)}`);
    await expect(page.getByTestId("code-box-2")).toHaveText(code[2]!);
    await expect(page).toHaveURL(/\/$/); // pas encore complet
    await page.keyboard.type(code[3]!);
    await expect(page).toHaveURL(new RegExp(`/join/${code}$`), { timeout: 10_000 });
  });

  test("code inconnu : message clair, on reste sur l'accueil", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.type("0000");
    await expect(page.locator("#code-error")).toContainText("Aucune soirée « 0000 »");
    await expect(page).toHaveURL(/\/$/);
  });

  test("onboarding : prénom, goûts (recherche d'artistes), perso GLB, puis capteurs", async ({
    page,
    request,
  }) => {
    const { code } = (await (await request.post("/api/parties", { data: {} })).json()) as {
      code: string;
    };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/join/${code}`);
    await page.locator("#name").fill("Inès");
    await page.getByRole("button", { name: "Continuer" }).click();
    // contexte d'arrivée : une intention, un seul geste
    await expect(page.getByRole("heading", { name: /Ce soir, tu viens pour/ })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /Me lâcher/ }).click();
    await expect(page.getByRole("heading", { name: /Ta musique dans la soirée/ })).toBeVisible({
      timeout: 10_000,
    });
    // Deezer au centre, import d'une autre app en second, pas de recherche d'artistes
    await expect(page.getByRole("button", { name: "Spotify" })).toBeVisible();
    await expect(page.locator("#taste-q")).toHaveCount(0);
    await page.getByRole("button", { name: /Continuer avec Deezer/ }).click();
    await page.locator("#deezer-q").fill("dadbond");
    await page
      .getByRole("button", { name: /C'est moi/ })
      .first()
      .click({ timeout: 15_000 });
    await page.getByRole("button", { name: /C'est parti/ }).click({ timeout: 15_000 });
    // les personnages GLB (planches animées), plus les anciennes silhouettes SVG
    await expect(page.getByRole("heading", { name: /Choisis ton perso/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Brume/ })).toBeVisible();
    await expect(page.getByText("Silhouette")).toHaveCount(0);
    await page.getByRole("radio", { name: /Rouge/ }).click();
    await page.getByRole("button", { name: /Je danse avec Rouge/ }).click();
    await expect(
      page
        .getByRole("button", { name: /Continuer sans capteur|Autoriser le mouvement|Je rejoins/ })
        .first(),
    ).toBeVisible();
    // le serveur a bien enregistré l'invité et ses goûts
    const party = (await (await request.get(`/api/parties/${code}`)).json()) as { guests: number };
    expect(party.guests).toBeGreaterThanOrEqual(1);
  });
});
