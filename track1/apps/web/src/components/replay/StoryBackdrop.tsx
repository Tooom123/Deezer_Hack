import styles from "./storyBackdrop.module.css";

export type StoryScene =
  "intro" | "peak" | "tracks" | "genres" | "podium" | "photos" | "reactions" | "final";

/** Le même sillon sur chaque affiche, recadré et éclairé selon le chapitre. */
export function StoryBackdrop({ scene, still = false }: { scene: StoryScene; still?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={styles.backdrop}
      data-scene={scene}
      data-still={still || undefined}
    >
      <div className={styles.disc}>
        <div className={styles.surface} />
      </div>
      <div className={styles.shade} />
      <div className={`grain ${styles.texture}`} />
    </div>
  );
}
