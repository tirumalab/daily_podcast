import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, BookOpen, ChevronLeft, ChevronRight, Clock3, Headphones, Pause, Play, Radio, X } from 'lucide-react';
import type { Chapter, Episode } from '@daily-dispatch/contracts';

const episode: Episode = {
  id: 'morning-001',
  type: 'morning',
  editionNumber: 1,
  publishedAt: '2026-07-16T14:30:00Z',
  title: 'The new AI race is not about the smartest model',
  editorNote: 'Today’s stories share one question: when intelligence becomes abundant, where does power move next?',
  durationSeconds: 1080,
  chapters: [
    { id: 'c1', eyebrow: 'The lead · 08:12', title: 'The battle moves above the model layer', summary: 'Distribution, memory, and workflow ownership are becoming the real competitive terrain.', whyItMatters: 'The next durable AI advantage may look more like a product system than a benchmark lead.', startSeconds: 0, durationSeconds: 492, sources: [] },
    { id: 'c2', eyebrow: 'Strategy · 05:04', title: 'Why consumer AI is becoming a habit contest', summary: 'Assistants are moving from occasional answers toward persistent, daily relationships.', whyItMatters: 'Habit formation could decide which products earn the right to orchestrate other services.', startSeconds: 492, durationSeconds: 304, sources: [] },
    { id: 'c3', eyebrow: 'Signals · 04:44', title: 'Three shifts worth carrying into the day', summary: 'A compressed look at startups, India, and the infrastructure beneath this week’s announcements.', whyItMatters: 'Small signals become useful when they point in the same direction.', startSeconds: 796, durationSeconds: 284, sources: [] },
  ],
};

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

export function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [selected, setSelected] = useState<Chapter | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  const chapter = useMemo(() => [...episode.chapters].reverse().find(item => position >= item.startSeconds) ?? episode.chapters[0], [position]);

  useEffect(() => {
    const timer = playing ? window.setInterval(() => setPosition(current => current >= episode.durationSeconds ? 0 : current + 1), 1000) : undefined;
    return () => { if (timer !== undefined) window.clearInterval(timer); };
  }, [playing]);

  function togglePlayback() {
    setPlaying(value => !value);
    setPlayerOpen(true);
  }

  function skipChapter(direction: number) {
    const current = episode.chapters.findIndex(item => item.id === chapter.id);
    const next = episode.chapters[Math.min(episode.chapters.length - 1, Math.max(0, current + direction))];
    setPosition(next.startSeconds);
  }

  return (
    <main>
      <header className="masthead">
        <div className="brand"><Radio size={17} strokeWidth={1.7} /> Daily Dispatch</div>
        <button className="archive"><BookOpen size={16} /> Archive</button>
      </header>

      <section className="edition">
        <div className="edition-line">
          <span>Morning edition</span><span>No. {String(episode.editionNumber).padStart(3, '0')}</span><span>Thursday · 7:30 PT</span>
        </div>
        <p className="kicker">The question behind today’s technology news</p>
        <h1>{episode.title}</h1>
        <p className="editor-note">{episode.editorNote}</p>

        <div className="actions">
          <button className="play" onClick={togglePlayback}>{playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />} {playing ? 'Pause briefing' : 'Play briefing'}</button>
          <button className="download" onClick={() => setDownloaded(true)}><ArrowDownToLine /> {downloaded ? 'Saved' : 'Download'}</button>
        </div>
        <div className="duration"><Clock3 size={15} /> 18 min <span /> Edited for your morning commute</div>
      </section>

      <section className="rundown">
        <div className="section-title"><span>Inside this edition</span><span>03 stories</span></div>
        {episode.chapters.map((item, index) => (
          <button className={`story story-${index + 1}`} key={item.id} onClick={() => setSelected(item)}>
            <span className="story-number">0{index + 1}</span>
            <span className="story-copy"><span className="eyebrow">{item.eyebrow}</span><strong>{item.title}</strong><span>{item.summary}</span></span>
            <ChevronRight className="story-arrow" size={22} />
          </button>
        ))}
      </section>

      <footer><span>Facts first. Interpretation labeled.</span><span>Pacific edition · v0.1</span></footer>

      {playerOpen && (
        <section className="commute-player" aria-label="Commute player">
          <button className="close" onClick={() => setPlayerOpen(false)}><X /></button>
          <div className="signal"><span /> Commute mode</div>
          <div className="chapter-index">Chapter {episode.chapters.findIndex(item => item.id === chapter.id) + 1} of {episode.chapters.length}</div>
          <h2>{chapter.title}</h2>
          <p>{chapter.whyItMatters}</p>
          <div className="progress"><div style={{ width: `${(position / episode.durationSeconds) * 100}%` }} /></div>
          <div className="times"><span>{formatTime(position)}</span><span>−{formatTime(episode.durationSeconds - position)}</span></div>
          <div className="transport">
            <button onClick={() => skipChapter(-1)}><ChevronLeft /></button>
            <button className="main-play" onClick={() => setPlaying(value => !value)}>{playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button>
            <button onClick={() => skipChapter(1)}><ChevronRight /></button>
          </div>
          <div className="player-meta"><button>1× speed</button><span><Headphones size={16} /> Ready for the drive</span></div>
        </section>
      )}

      {selected && (
        <div className="sheet-wrap" onClick={() => setSelected(null)}>
          <article className="story-sheet" onClick={event => event.stopPropagation()}>
            <button className="close" onClick={() => setSelected(null)}><X /></button>
            <span className="eyebrow">Story brief</span><h2>{selected.title}</h2>
            <h3>What happened</h3><p>{selected.summary}</p>
            <h3>Our read</h3><p>{selected.whyItMatters}</p>
            <h3>What remains uncertain</h3><p>The direction is visible; which product captures the habit is not.</p>
            <div className="source-note">Source links will appear here when the evidence pipeline is connected.</div>
          </article>
        </div>
      )}
      <audio ref={audioRef} />
    </main>
  );
}
