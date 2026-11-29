import { expect, test } from "@playwright/test";

/** L'entrée du produit est l'app Deezer : la soirée, le profil et les playlists y sont reliés. */
test.describe("App Deezer", () => {
  test("la racine ouvre l'app Deezer, la soirée se lance depuis la carte de l'accueil", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("link", { name: "Soirée", exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: /Nouveau.*Lancer ma soirée/ }).click();
    await expect(page).toHaveURL(/\/app\/party$/);
    await expect(page.getByRole("button", { name: "Lancer ma soirée" })).toBeVisible();
  });

  test("écran large : lecteur web (barre latérale, recherche, profil), soirées et playlists", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/app");
    await expect(page.getByRole("link", { name: "Rap FR du moment" })).toBeVisible();
    await page.getByRole("link", { name: "Profil" }).click();
    await expect(page).toHaveURL(/\/app\/profile$/);
    // le profil du compte est aussi le Space : même identité, soirées et playlists, souvenirs
    await expect(page.getByText("Deezer Premium")).toBeVisible();
    await expect(page.getByText("Space", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mes playlists" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ma soirée" })).toHaveCount(0);
    await page.goto("/deezy");
    await expect(page).toHaveURL(/\/app\/profile$/);
  });

  test("un mix s'ouvre comme une playlist et son titre passe dans le mini-lecteur", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/mix/flow");
    await expect(page.getByRole("heading", { name: "Flow" })).toBeVisible();
    const first = page.getByRole("list").getByRole("button").first();
    const title = await first.locator("span > span").first().innerText();
    await first.click();
    await expect(page.getByRole("button", { name: "Lecture" }).last().locator("..")).toContainText(
      title,
    );
  });
});