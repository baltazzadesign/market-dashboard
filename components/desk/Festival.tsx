import { memo } from 'react';
import { useMotionTarget } from '../dashboard/LiveInterface';
import { useFestival } from './Personal';
import { illustrations, Pin, type Holiday } from './FestivalArt';
import styles from './Festival.module.css';

const greetings = {
  크리스마스: 'Merry Christmas',
  설날: '새해 복 많이 받으세요',
  추석: '풍요로운 한가위',
  새해: 'Happy New Year',
};

export function FestivalPin() {
  const festival = useFestival();
  if (festival === '기본') return null;
  return <svg viewBox="0 0 64 64" className={styles.pin} aria-hidden="true" focusable="false">
    <Pin festival={festival}/>
  </svg>;
}

const Landscape = memo(function Landscape({ festival }: { festival: Holiday }) {
  const Art = illustrations[festival];
  return <>
    <svg className={styles.hills} viewBox="0 0 1200 100" preserveAspectRatio="none">
      <path fill="currentColor" opacity=".15" d="M0 12 72 42 132 28 211 65 330 48 405 79 485 70 589 94 754 68 814 80 907 40 985 59 1088 22 1153 37 1200 21V100H0Z"/>
      <path fill="currentColor" opacity=".23" d="M0 42Q98 97 252 64T513 93H644Q769 101 912 65T1200 55V100H0Z"/>
      <path fill="currentColor" opacity=".6" d="M0 93Q110 82 350 96T830 97Q1109 86 1200 93V100H0Z"/>
    </svg>
    {['left','right'].map(side=><svg key={side} className={styles[side]} viewBox="0 0 160 100">
      <Art right={side === 'right'}/>
    </svg>)}
    <div className={styles.greeting}>{greetings[festival]}</div>
  </>;
});

function Scene({ festival, preview }: { festival: Holiday; preview: boolean }) {
  const {ref, active} = useMotionTarget<HTMLDivElement>();
  return <div ref={ref} className={preview ? styles.preview : styles.frame} aria-hidden="true" data-season={festival} data-active={active}>
    <div className={styles.scene}>
      <div className={styles.specks}/>
      <Landscape festival={festival}/>
      <div className={styles.lights}/>
    </div>
  </div>;
}

export function FestivalScene({ preview = false }: { preview?: boolean }) {
  const festival = useFestival();
  if (festival === '기본') return null;
  const Art = illustrations[festival];
  return <>
    <Scene festival={festival} preview={preview}/>
    {!preview && <div className={styles.sides} aria-hidden="true">
      {[false,true].map(right=><div key={String(right)} className={styles.rail}>
        <div className={styles.specks}/>
        <svg viewBox="0 0 160 100">
          <Art right={right}/>
        </svg>
      </div>)}
    </div>}
  </>;
}
