import { useEffect } from 'react';
import { askPersistentStorage } from './db';
import { Scene } from './scene/Scene';
import { useStore } from './store';
import type { Tool } from './types';
import { BuildUI, TopBar } from './ui/BuildUI';
import { Home } from './ui/Home';
import { EditQueue } from './ui/ImageEditor';
import { Library } from './ui/Library';
import { VisitUI } from './ui/VisitUI';

const KEY_TOOLS: Record<string, Tool> = {
  Digit1: 'select', Digit2: 'delete', Digit3: 'copy', Digit4: 'wall', Digit5: 'room',
};

export function App() {
  const screen = useStore((s) => s.screen);

  useEffect(() => {
    askPersistentStorage();
  }, []);

  // Number keys pick tools in Build mode.
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const s = useStore.getState();
      if (s.screen !== 'build' || e.ctrlKey || e.metaKey) return;
      if (KEY_TOOLS[e.code]) s.setTool(KEY_TOOLS[e.code]);
      if (e.code === 'KeyP') s.set({ cardsOpen: !s.cardsOpen });
      if (e.code === 'PageUp' && s.level < 2) s.set({ level: s.level + 1, selected: null, hover: null });
      if (e.code === 'PageDown' && s.level > 0) s.set({ level: s.level - 1, selected: null, hover: null });
    };
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  }, []);

  if (screen === 'home' || screen === 'library')
    return (
      <>
        {screen === 'home' ? <Home /> : <Library />}
        <EditQueue />
      </>
    );
  return (
    <div className="workspace">
      <EditQueue />
      <Scene />
      {screen === 'build' && <BuildUI />}
      {screen === 'visit' && <VisitUI />}
      {screen === 'build' && <TopBar />}
    </div>
  );
}
