import type { ReactNode } from 'react';
import styles from './WorkspaceHeading.module.css';

export default function WorkspaceHeading({ title, description, children }: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return <header className={styles.heading}>
    <div className={styles.copy}><h1>{title}</h1><p>{description}</p></div>
    {children && <div className={styles.actions}>{children}</div>}
  </header>;
}
