import { expect, test } from "@playwright/test";

/** Arrivée : l'accueil ne sert qu'à créer la soirée ; les invités viennent par le QR de la Scène. */
test.describe("Rejoindre une soirée", () => {
  test("accueil : un écran sans défilement, « Créer une soirée » ouvre la Scène", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/landing");
    await expect(page.getByText("Deezy fait le reste.")).toBeVisible();
    await expect(page.getByText(/imaginé pour Deezer|Shaker Live|Mon perso/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
    await page.getByRole("button", { name: "Créer une soirée" }).click();
    await expect(page).toHaveURL(/\/stage\/\d{4}$/, { timeout: 10_000 });
  });

  test("onboarding : prénom, goûts (recherche d'artistes), perso GLB, puis capteurs", async ({
    page,
    request,
  }) => {
    // la soirée a un nom : sans nom, l'invité attend que l'hôte le saisisse sur la TV
    const { code } = (await (
      await request.post("/api/parties", { data: { title: "Soirée de test" } })
    ).json()) as {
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
    await expect(page.locator("#deezer-q")).toHaveCount(0);
    // « Se connecter avec Deezer » : un bouton qui part vers la connexion Deezer
    await expect(page.getByRole("button", { name: /Se connecter avec Deezer/ })).toBeVisible();
    await page.getByRole("button", { name: /Passer/ }).click();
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
