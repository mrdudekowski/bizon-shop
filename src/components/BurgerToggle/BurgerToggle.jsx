import styles from "./BurgerToggle.module.css";

const BurgerToggle = ({ isOpen, onToggle, inverted = false, showLabel = false }) => (
  <button
    className={`${styles.toggle} ${isOpen ? styles.open : ""} ${inverted ? styles.inverted : ""} ${showLabel ? styles.toggleLabel : ""}`}
    type="button"
    aria-label={isOpen ? "Закрыть меню" : "Открыть меню"}
    aria-expanded={isOpen}
    aria-controls="burger-menu"
    onClick={() => onToggle(!isOpen)}
  >
    <span className={styles.icon} aria-hidden="true">
      <span className={`${styles.bar} ${styles.barTop}`} />
      <span className={`${styles.bar} ${styles.barMiddle}`} />
      <span className={`${styles.bar} ${styles.barBottom}`} />
    </span>
    {showLabel ? <span className={styles.menuLabel}>Меню</span> : null}
  </button>
);

export default BurgerToggle;

