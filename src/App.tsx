import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_HOTBAR } from '../shared/constants';
import { PLACEABLE_BLOCKS } from '../shared/blocks';
import type { PlayerState, WorldInfo } from '../shared/protocol';
import { createSurvivalState, type GameMode, type SurvivalState } from '../shared/survival';
import { VoxelEngine, type EngineMetrics, type GraphicsQuality } from './game/Engine';
import { apiUrl } from './game/config';
import type { ConnectionStatus } from './game/WorldClient';
import { ChatPanel, Hud, InventoryPanel, Logo, PauseMenu, SettingsPanel, StartScreen, TouchControls } from './components/GameUI';

interface Session {
  player: PlayerState;
  world: WorldInfo;
}

type Panel = 'inventory' | 'settings' | 'chat' | null;

const initialMetrics: EngineMetrics = { fps: 0, chunks: 0, players: 1, triangles: 0 };

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<VoxelEngine | null>(null);
  const startedRef = useRef(false);
  const panelRef = useRef<Panel>(null);
  const touchLookRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [pointerLocked, setPointerLocked] = useState(false);
  const [fallbackLook, setFallbackLook] = useState(false);
  const [paused, setPaused] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [hotbar, setHotbar] = useState<number[]>(DEFAULT_HOTBAR);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [survival, setSurvival] = useState<SurvivalState>(() => createSurvivalState());
  const [gameMode, setGameMode] = useState<GameMode>('creative');
  const [metrics, setMetrics] = useState<EngineMetrics>(initialMetrics);
  const [targetName, setTargetName] = useState<string | null>(null);
  const [thirdPerson, setThirdPerson] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; playerId: string; name: string; message: string; sentAt: number }>>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [quality, setQuality] = useState<GraphicsQuality>('high');
  const [renderDistance, setRenderDistance] = useState(4);
  const [isTouch] = useState(() => typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window));

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const openPanel = useCallback((next: Exclude<Panel, null>) => {
    panelRef.current = next;
    setPanel(next);
    setPaused(false);
    engineRef.current?.exit();
  }, []);

  const closePanel = useCallback(() => {
    panelRef.current = null;
    setPanel(null);
    setPaused(false);
    if (startedRef.current && engineRef.current) {
      if (isTouch) engineRef.current.setTouchActive(true);
      else engineRef.current.requestPointerLock();
    }
  }, [isTouch]);

  const togglePanel = useCallback((next: Exclude<Panel, null>) => {
    if (panelRef.current === next) closePanel();
    else openPanel(next);
  }, [closePanel, openPanel]);

  const captureMouse = useCallback(() => {
    setPaused(false);
    engineRef.current?.requestPointerLock();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    fetch(apiUrl('/api/session'), { credentials: 'include' })
      .then(async (response) => {
        const body = await response.json() as Session & { error?: string };
        if (!response.ok) throw new Error(body.error ?? 'Unable to create a world session');
        return body;
      })
      .then((body) => {
        if (cancelled) return;
        setGameMode(body.player.gameMode ?? 'creative');
        setSession(body);
      })
      .catch((error: unknown) => { if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Unable to connect'); });
    return () => { cancelled = true; };
  }, [retry]);

  useEffect(() => {
    if (!session?.world.id || !containerRef.current || engineRef.current) return;
    let engine: VoxelEngine;
    try {
      engine = new VoxelEngine({
        container: containerRef.current,
        worldId: session.world.id,
        callbacks: {
          onStatus: setStatus,
          onReady: () => setReady(true),
          onPlayers: setPlayers,
          onChat: (message) => setChatMessages((current) => [...current, message].slice(-50)),
          onSaved: () => {
            setSaved(true);
            showToast('Explorer position saved');
            setTimeout(() => setSaved(false), 2500);
          },
          onError: showToast,
          onHotbar: (nextHotbar, selected) => { setHotbar(nextHotbar); setSelectedSlot(selected); },
          onSurvival: setSurvival,
          onPlayerMode: (player) => {
            setGameMode(player.gameMode ?? 'creative');
            setSession((current) => current ? { ...current, player } : current);
          },
          onMetrics: setMetrics,
          onTarget: setTargetName,
          onPerspective: setThirdPerson,
          onPointerLockChange: (locked) => {
            setPointerLocked(locked);
            if (!locked && startedRef.current && !panelRef.current && !isTouch) setPaused(true);
          },
          onFallbackLook: setFallbackLook,
          onInventoryToggle: () => togglePanel('inventory'),
          onChatToggle: () => togglePanel('chat'),
        },
      });
      engineRef.current = engine;
      const preferences = localStorage.getItem('strata-preferences');
      if (preferences) {
        try {
          const parsed = JSON.parse(preferences) as { quality?: GraphicsQuality; renderDistance?: number };
          if (parsed.quality) { setQuality(parsed.quality); engine.setQuality(parsed.quality); }
          if (parsed.renderDistance) { setRenderDistance(parsed.renderDistance); engine.setRenderDistance(parsed.renderDistance); }
        } catch { /* Invalid preferences are harmless. */ }
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'WebGL could not be started');
    }
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // The world id identifies the engine; profile edits must not recreate the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.world.id, showToast, togglePanel, isTouch]);

  useEffect(() => {
    const capture = () => captureMouse();
    window.addEventListener('strata:capture', capture);
    return () => window.removeEventListener('strata:capture', capture);
  }, [captureMouse]);

  const enterWorld = () => {
    startedRef.current = true;
    setStarted(true);
    setPaused(false);
    panelRef.current = null;
    setPanel(null);
    engineRef.current?.enter();
  };

  const returnToTitle = () => {
    startedRef.current = false;
    setStarted(false);
    setPaused(false);
    panelRef.current = null;
    setPanel(null);
    engineRef.current?.exit();
  };

  const updateQuality = (value: GraphicsQuality) => {
    setQuality(value);
    engineRef.current?.setQuality(value);
    localStorage.setItem('strata-preferences', JSON.stringify({ quality: value, renderDistance }));
  };

  const updateRenderDistance = (value: number) => {
    setRenderDistance(value);
    engineRef.current?.setRenderDistance(value);
    localStorage.setItem('strata-preferences', JSON.stringify({ quality, renderDistance: value }));
  };

  const saveName = async (name: string) => {
    try {
      const response = await fetch(apiUrl('/api/session'), {
        method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
      });
      const body = await response.json() as { player?: PlayerState; error?: string };
      if (!response.ok || !body.player) throw new Error(body.error ?? 'Unable to save name');
      setSession((current) => current ? { ...current, player: body.player! } : current);
      showToast('Explorer name saved');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save name');
    }
  };

  const updateMode = (mode: GameMode) => {
    engineRef.current?.setMode(mode);
    showToast(`Switching to ${mode} mode…`);
  };

  const savePosition = () => {
    setSaved(false);
    showToast('Saving explorer position…');
    engineRef.current?.save();
  };

  const sendChat = (message: string) => {
    engineRef.current?.client.chat(message);
    closePanel();
  };

  const iconForBlock = useCallback((block: number) => engineRef.current?.getBlockIcon(block) ?? '', []);
  const iconForItem = useCallback((item: number) => engineRef.current?.getItemIcon(item) ?? '', []);
  const worldName = session?.world.name ?? 'Origin';
  const seed = session?.world.seed ?? 'loading';

  if (!session) {
    return <div className="loading-screen"><Logo /><div className="loading-mark"><span /></div><h1>{loadError ? 'The world is out of reach.' : 'Finding your world…'}</h1><p>{loadError ?? 'Creating a secure guest session and opening the authority connection.'}</p>{loadError ? <button className="primary-button" onClick={() => setRetry((value) => value + 1)}>Try again</button> : null}</div>;
  }

  return (
    <main className="app-shell">
      <div ref={containerRef} className="game-container" />
      {isTouch && started && !panel ? (
        <div
          className="touch-look-surface"
          onPointerDown={(event) => {
            touchLookRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
            engineRef.current?.setTouchActive(true);
          }}
          onPointerMove={(event) => {
            const previous = touchLookRef.current;
            if (!previous || previous.id !== event.pointerId) return;
            engineRef.current?.touchLook(event.clientX - previous.x, event.clientY - previous.y);
            touchLookRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerUp={() => { touchLookRef.current = null; }}
          onPointerCancel={() => { touchLookRef.current = null; }}
        />
      ) : null}
      {!started ? <StartScreen worldName={worldName} seed={seed} ready={ready} status={status} chunks={metrics.chunks} players={players.length + 1} gameMode={gameMode} error={loadError} onEnter={enterWorld} onRetry={() => { setSession(null); setRetry((value) => value + 1); }} /> : null}
      {started ? <>
        <Hud
          worldName={worldName} status={status} players={players} hotbar={hotbar} selectedSlot={selectedSlot}
          targetName={targetName} metrics={metrics} thirdPerson={thirdPerson} pointerLocked={pointerLocked} showCapture={!paused && !panel && !fallbackLook} fallbackLook={fallbackLook} isTouch={isTouch}
          survival={survival} gameMode={gameMode} iconForItem={iconForItem} onRespawn={() => engineRef.current?.respawn()} onSelectSlot={(slot) => engineRef.current?.selectSlot(slot)}
          onInventory={() => togglePanel('inventory')} onSettings={() => togglePanel('settings')} onChat={() => togglePanel('chat')} onTitle={returnToTitle}
        />
        {panel === 'inventory' ? <InventoryPanel blocks={PLACEABLE_BLOCKS} selectedSlot={selectedSlot} gameMode={gameMode} survival={survival} iconForBlock={iconForBlock} iconForItem={iconForItem} onSelect={(block) => engineRef.current?.setHotbarSlot(selectedSlot, block)} onSelectSlot={(slot) => engineRef.current?.selectSlot(slot)} onUse={(slot) => engineRef.current?.useItem(slot)} onCraft={(recipeId) => engineRef.current?.craft(recipeId)} onClose={closePanel} /> : null}
        {panel === 'settings' ? <SettingsPanel quality={quality} renderDistance={renderDistance} name={session.player.name} gameMode={gameMode} onQuality={updateQuality} onMode={updateMode} onRenderDistance={updateRenderDistance} onName={saveName} onClose={closePanel} /> : null}
        {panel === 'chat' ? <ChatPanel messages={chatMessages} onSend={sendChat} onClose={closePanel} /> : null}
        {paused && !panel ? <PauseMenu onResume={captureMouse} onSave={savePosition} onSettings={() => openPanel('settings')} onTitle={returnToTitle} saved={saved} /> : null}
        {isTouch && !panel ? <TouchControls onMove={(x, y) => engineRef.current?.setTouchMove(x, y)} onJump={() => engineRef.current?.touchJump()} onBreak={() => engineRef.current?.touchBreak()} onPlace={() => engineRef.current?.touchPlace()} onInventory={() => openPanel('inventory')} /> : null}
      </> : null}
      {toast ? <div className="toast" role="status">{toast}</div> : null}
    </main>
  );
}
