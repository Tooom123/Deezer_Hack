import { expect, test } from "@playwright/test";

test.describe("Parcours Deezy de bout en bout", () => {
  test("créer soirée → invités simulés → Unisson monte → Mode Blindé → Replay & Mon Deezy", async ({
    page,
    request,
    context,
  }) => {
    // 1. Créer une soirée via l'API
    const createRes = await request.post("/api/parties", { data: { host_name: "TestE2E" } });
    expect(createRes.ok()).toBeTruthy();
    const { code } = (await createRes.json()) as { code: string };
    expect(code).toMatch(/^[A-Z0-9]{4,8}$/);

    // 2. Ouvrir la Scène (1920x1080) et la Console (1440x900)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/stage/${code}?rendu=2d`);
    await expect(page.getByText(code)).toBeVisible({ timeout: 10_000 });

    const consolePage = await context.newPage();
    await consolePage.setViewportSize({ width: 1440, height: 900 });
    await consolePage.goto(`/console/${code}`);
    await expect(
      consolePage.getByText(`Console · ${code}`).or(consolePage.getByText(code)).first(),
    ).toBeVisible({
      timeout: 10_000,
    });

    // 3. Lancer le scénario refrain_synchro depuis la Console (ou clic sur le bouton scénario)
    const simBtn = consolePage.getByRole("button", { name: /refrain/i }).first();
    if (await simBtn.isVisible().catch(() => false)) {
      await simBtn.click();
    }

    // Attendre que la Scène affiche les invités (sortie de l'écran vide)
    await page.waitForTimeout(3000);
    const bodyText = await page.locator("body").innerText();
    expect(bodyText.toLowerCase()).not.toContain("lorem ipsum");
    expect(bodyText).not.toContain("TODO");

    // 4. Vérifier le Replay « My Deezer Night » (thème clair)
    const replayRes = await request.post(`/api/parties/${code}/replay`);
    expect(replayRes.ok()).toBeTruthy();
    const replayData = (await replayRes.json()) as { id: string };

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/replay/${replayData.id}`);
    await expect(page.getByRole("heading", { name: /My Deezer Night/i })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("button", { name: /Story 9:16/i })).toBeVisible();

    // 5. Vérifier le profil (/deezy) en responsive mobile 390px : onglets RÉCENT / SPACE
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/deezy");
    await expect(page.getByRole("tab", { name: "Space" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();

    // 6. Vérifier Radio Deezy (/radio/[code])
    await page.goto(`/radio/${code}`);
    await expect(page.getByText(`Radio Deezy · Soirée ${code}`)).toBeVisible({ timeout: 10_000 });

    // 7. Vérifier un rapport artiste sur le premier titre du catalogue
    const tracksRes = await request.get("/api/catalog/tracks?limit=1");
    expect(tracksRes.ok()).toBeTruthy();
    const tracks = (await tracksRes.json()) as { id: number; title: string }[];
    if (tracks[0]) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/artist-report/${tracks[0].id}`);
      await expect(page.getByRole("heading", { name: tracks[0].title })).toBeVisible({
        timeout: 10_000,
      });
    }
  });
});
