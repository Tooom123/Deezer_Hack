import { expect, test } from "@playwright/test";

test.use({
  viewport: { width: 390, height: 844 },
  permissions: ["camera"],
  launchOptions: {
    executablePath: process.env.PW_CHROMIUM || undefined,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

test("le + du Space cadre, prend et ajoute une photo dans la même encoche", async ({ page }) => {
  const person = { id: "camera-guest", name: "Camille" };
  const night = {
    id: "camera-night",
    title: "Soirée",
    member: true,
    startedAt: 1,
    guests: [],
    tracks: [],
    stickers: [],
    cards: [],
    guestCount: 1,
    photoCount: 0,
  };
  await page.addInitScript((id) => localStorage.setItem("deezy.profile.id", id), person.id);
  await page.route("**/api/deezy/camera-guest", (route) => route.fulfill({ json: person }));
  await page.route(/\/api\/nights\/camera-night(?:\?.*)?$/, (route) =>
    route.fulfill({ json: night }),
  );
  const uploads: Buffer[] = [];
  await page.route("**/api/nights/camera-night/photos?deezyId=camera-guest", async (route) => {
    expect(route.request().headers()["content-type"]).toBe("image/jpeg");
    uploads.push(route.request().postDataBuffer()!);
    if (uploads.length === 1) {
      await route.fulfill({ status: 503, json: { detail: "Envoi interrompu" } });
      return;
    }
    await route.fulfill({
      json: {
        id: "captured",
        kind: "photo",
        authorName: person.name,
        authorId: person.id,
        photoUrl: "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
        stickers: [],
        reactions: [],
      },
    });
  });

  await page.goto("/night/camera-night");
  await page.getByRole("tab", { name: "Space" }).click();
  const open = page.getByRole("button", { name: "Prendre une photo pour le Space" });
  const panel = page.getByRole("dialog", { name: "Appareil photo du Space" });
  const shutter = panel.getByRole("button", { name: "Prendre et ajouter la photo" });
  await open.click();
  await expect(shutter).toBeVisible();
  const track = await panel
    .locator("video")
    .evaluateHandle((v) => ((v as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]!);
  expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(210);
  await panel.getByRole("button", { name: "Fermer l’appareil photo" }).click();
  expect(await track.evaluate((t) => t.readyState)).toBe("ended");
  expect(uploads).toHaveLength(0);

  await open.click();
  await shutter.click();
  await expect(panel.getByText("Envoi interrompu")).toBeVisible();
  await panel.getByRole("button", { name: "Réessayer" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Photo de Camille" })).toBeVisible();
  expect(uploads).toHaveLength(2);
  expect(uploads[0]!.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  expect(uploads[1]).toEqual(uploads[0]);
});
