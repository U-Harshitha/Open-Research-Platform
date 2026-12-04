import React, { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { MODES, PROJECT_BY_SLUG, modeOfProject } from '../data/modes.js';
import { CoverArt } from '../components/ui/Cover.jsx';
import { LogoMark } from '../components/ui/Logo.jsx';
import DisciplineTag from '../components/ui/DisciplineTag.jsx';
import { useMode } from '../context/ModeContext.jsx';

// 1200×630 share card, rendered to an image by scripts/make-og.mjs. Not linked anywhere.
export default function OgCard() {
  const { slug } = useParams();
  const project = PROJECT_BY_SLUG[slug];
  const mode = project ? modeOfProject(project) : slug === 'stories' ? 'stories' : 'research';
  const M = MODES[mode];
  const { setMode } = useMode();
  useEffect(() => {
    setMode(mode);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div id="og" className="relative flex overflow-hidden bg-paper" style={{ width: 1200, height: 630, backgroundImage: 'var(--grain)' }}>
      <div className="flex flex-1 flex-col justify-between p-16">
        <p className="flex items-center gap-3 font-serif text-2xl"><LogoMark className="h-10 w-10" /> {M.brand}</p>
        {project ? (
          <div>
            <div className="mb-5 flex gap-2">{project.disciplines.map((d) => <DisciplineTag key={d} id={d} />)}</div>
            <h1 className="display text-[3.6rem] leading-[1.04]">{project.title}</h1>
            <p className="mt-5 max-w-[40rem] font-serif text-2xl italic leading-snug text-ink-2">{project.question}</p>
          </div>
        ) : (
          <div>
            <h1 className="display text-[5rem] leading-[1.02]">
              {mode === 'stories' ? <>Every story needs a <i>first</i> <span className="marker">reader.</span></> : <>Research is better <i>written</i> <span className="marker">together.</span></>}
            </h1>
            <p className="mt-6 max-w-[42rem] text-2xl leading-snug text-ink-2">
              {mode === 'stories' ? 'Draft with co-writers, gather beta notes, remix what’s free.' : 'Draft with collaborators, share data and methods, take open review.'}
            </p>
          </div>
        )}
        <p className="font-mono text-base uppercase tracking-[0.18em] text-ink-3">{M.motto}</p>
      </div>
      {project && (
        <div className="flex w-[420px] items-center justify-center bg-sunken/60">
          <div className="w-[300px] rotate-[3deg] overflow-hidden rounded-[4px_8px_8px_4px] shadow-2xl"><CoverArt project={project} className="block h-auto w-full" /></div>
        </div>
      )}
    </div>
  );
}
