import styles from "./share-ring.module.css";

const HIGH = 0.8;

export function ShareRing({ share = 0 }: { readonly share?: number }) {
  return (
    <svg aria-hidden="true" className={styles.ring} viewBox="0 0 16 16">
      <circle className={styles.track} cx="8" cy="8" r="6" />
      <circle
        className={styles.fill}
        cx="8"
        cy="8"
        data-level={share >= HIGH ? "high" : undefined}
        pathLength="100"
        r="6"
        strokeDasharray={`${share * 100} 100`}
      />
    </svg>
  );
}
