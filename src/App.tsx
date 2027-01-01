import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  MinecraftGame,
  hasSavedGame,
  type GameMode,
  type GraphicsQuality,
  type HudState,
} from './minecraft/game';
import { PLACEABLE_BLOCKS, getBlock } from './minecraft/blocks';
import { ALL_RECIPES, getItem, getItemName, getItemIcon } from './minecraft/items';
import { dimensionName } from './minecraft/dimensions';
import { COMMAND_REFERENCE, GAME_RULES } from './minecraft/commands';

type Panel = 'inventory' | 'settings' | 'rules' | 'commands' | 'chest' | 'furnace' | null;

interface CommandLine {
  command: string;
  message: string;
  ok: boolean;
}

const blockStyle = (id: number): CSSProperties => ({
  backgroundImage: `url("${getItemIcon(id)}")`,
  backgroundSize: 'contain',
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
  imageRendering: 'pixelated',
});

function BlockIcon({ id, className = '' }: { id: number; className?: string }) {
  return <i className={`block-icon ${className}`} style={blockStyle(id)} aria-hidden="true" />;
}

function StatusPips({ value, kind }: { value: number; kind: 'health' | 'hunger' }) {
  const filled = Math.ceil(value / 2);
  return (
    <div className={`stat-pips ${kind}`} aria-label={`${kind}: ${value} of 20`}>
      {Array.from({ length: 10 }, (_, index) => <i key={index} className={index < filled ? 'full' : 'empty'} />)}
    </div>
  );
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<MinecraftGame | null>(null);
  const panelRef = useRef<Panel>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commandInputRef = useRef<HTMLInputElement>(null);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<GameMode>('creative');
  const [seed, setSeed] = useState('1337');
  const [fresh, setFresh] = useState(true);
  const [hasSave, setHasSave] = useState(() => hasSavedGame());
  const [hud, setHud] = useState<HudState | null>(null);
  const [panel, setPanelState] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [commandLines, setCommandLines] = useState<CommandLine[]>([]);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [renderDistance, setRenderDistance] = useState(1);
  const [isTouch] = useState(() => typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2600);
  }, []);

  const changePanel = useCallback((next: Panel) => {
    panelRef.current = next;
    setPanelState(next);
    if (next) gameRef.current?.exit();
    else if (started) gameRef.current?.enter();
  }, [started]);

  useEffect(() => {
    if (!started || !containerRef.current) return;
    setLoading(true);
    setError(null);
    setHud(null);
    let game: MinecraftGame | null = null;
    try {
      game = new MinecraftGame({
        container: containerRef.current,
        seed,
        mode,
        fresh,
        onHud: setHud,
        onReady: () => {
          setLoading(false);
          game?.enter();
        },
        onError: (message) => {
          setError(message);
          setLoading(false);
        },
        onMessage: showNotice,
        onInventoryToggle: () => changePanel(panelRef.current === 'inventory' ? null : 'inventory'),
        onCommandToggle: () => changePanel(panelRef.current === 'commands' ? null : 'commands'),
        onContainerToggle: (kind) => changePanel(kind),
      });
      gameRef.current = game;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The 3D renderer could not start');
      setLoading(false);
    }
    return () => {
      game?.dispose();
      if (gameRef.current === game) gameRef.current = null;
    };
    // A new game is created only when entering from the title screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  useEffect(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (panel === 'commands') commandInputRef.current?.focus();
  }, [panel]);

  const startGame = (freshGame: boolean) => {
    setFresh(freshGame);
    setStarted(true);
    setLoading(true);
    setError(null);
    setPanelState(null);
    panelRef.current = null;
    setCommandInput('');
    setCommandLines([]);
    setCommandHistory([]);
    setHistoryIndex(-1);
  };

  const returnToTitle = () => {
    gameRef.current?.dispose();
    gameRef.current = null;
    setStarted(false);
    setLoading(false);
    setHud(null);
    setPanelState(null);
    panelRef.current = null;
    setError(null);
    setCommandInput('');
    setCommandLines([]);
    setCommandHistory([]);
    setHistoryIndex(-1);
    setHasSave(hasSavedGame());
  };

  const updateMode = (next: GameMode) => {
    setMode(next);
    gameRef.current?.setMode(next);
    if (gameRef.current) setHud(gameRef.current.getHud());
  };

  const saveWorld = () => {
    if (!gameRef.current) return;
    const saved = gameRef.current.save();
    setHasSave(hasSavedGame());
    showNotice(saved ? 'World saved in this browser' : 'Could not save in this browser');
  };

  const craft = (recipeId: string) => {
    if (!gameRef.current) return;
    gameRef.current.craft(recipeId);
    setHud(gameRef.current.getHud());
  };

  const chooseBlock = (id: number) => {
    if (!gameRef.current || !hud) return;
    gameRef.current.setHotbarBlock(hud.selectedSlot, id);
    setHud(gameRef.current.getHud());
  };

  const runCommand = (event: FormEvent) => {
    event.preventDefault();
    const game = gameRef.current;
    const input = commandInput.trim();
    if (!game || !input) return;
    const result = game.executeCommand(input);
    const displayedCommand = input.startsWith('/') ? input : `/${input}`;
    setCommandLines((lines) => [...lines.slice(-7), { command: displayedCommand, message: result.message, ok: result.ok }]);
    setCommandHistory((history) => [...history.slice(-49), input]);
    setHistoryIndex(-1);
    setCommandInput('');
    setHud(game.getHud());
  };

  const selectedId = hud?.hotbar[hud.selectedSlot]?.id ?? 0;
  const selectedName = selectedId ? getItemName(selectedId) : 'Empty';

  return (
    <main className="voxel-app">
      <div ref={containerRef} className="game-container" />

      {!started ? (
        <section className="start-screen">
          <div className="start-card">
            <div className="logo"><span className="logo-cube" aria-hidden="true">◆</span> VOXEL WORLD</div>
            <p className="eyebrow">ORIGINAL SANDBOX EDITION</p>
            <h1>Build. Explore.<br /><em>Survive.</em></h1>
            <p className="start-copy">A fresh voxel sandbox with mining, building, crafting, survival, three dimensions, an expanded creature roster, and persistent local saves. No account or external service needed.</p>
            <label className="seed-label">WORLD SEED
              <input value={seed} onChange={(event) => setSeed(event.target.value)} maxLength={32} placeholder="1337 or text" />
            </label>
            <div className="mode-picker" aria-label="Game mode">
              <button className={mode === 'creative' ? 'active' : ''} onClick={() => setMode('creative')}>Creative</button>
              <button className={mode === 'survival' ? 'active' : ''} onClick={() => setMode('survival')}>Survival</button>
            </div>
            <button className="primary-button new-world-button" onClick={() => startGame(true)}>New World <span>→</span></button>
            {hasSave ? <button className="secondary-button continue-button" onClick={() => startGame(false)}>Continue saved world</button> : null}
            <button className="secondary-button rules-button" onClick={() => changePanel('rules')}>Rules & commands</button>
            <p className="start-note">Java-style seed parsing · original terrain · progress saved locally.</p>
          </div>
          <aside className="start-aside">
            <div className="aside-rule" />
            <p className="eyebrow">FIELD GUIDE</p>
            <h2>Your world is yours.</h2>
            <p>Gather resources, craft tools and blocks, build something enormous, or explore in Survival.</p>
            <div className="control-list">
              <div><span>Move</span><kbd>W A S D</kbd></div>
              <div><span>Look</span><kbd>MOUSE</kbd></div>
              <div><span>Hit / mine</span><kbd>LEFT CLICK</kbd></div>
              <div><span>Place</span><kbd>RIGHT CLICK</kbd></div>
              <div><span>Inventory</span><kbd>E</kbd></div>
              <div><span>Commands</span><kbd>/ OR T</kbd></div>
              <div><span>Creative flight</span><kbd>F</kbd></div>
              <div><span>Change perspective</span><kbd>F5</kbd></div>
              <div><span>Portals & summons</span><kbd>/PORTAL · /SUMMON</kbd></div>
            </div>
          </aside>
        </section>
      ) : null}

      {started ? (
        <>
          {loading ? <div className="game-loading"><span className="loading-cube">◆</span><h2>Generating your world…</h2><p>Building terrain locally</p></div> : null}
          {error ? (
            <div className="error-screen">
              <h1>Unable to start the 3D view</h1>
              <p>{error}</p>
              <button className="primary-button" onClick={returnToTitle}>Back to title</button>
            </div>
          ) : null}
          {hud && !error ? (
            <div className="hud">
              <header className="hud-top">
                <div className="hud-brand"><span aria-hidden="true">◆</span> VOXEL WORLD <small>{hud.mode.toUpperCase()}</small></div>
                <div className="hud-actions">
                  <button onClick={() => changePanel('inventory')}>Inventory <kbd>E</kbd></button>
                  <button onClick={() => changePanel('settings')}>Settings</button>
                  <button className="rules-action" onClick={() => changePanel('rules')}>Rules</button>
                  <button onClick={() => changePanel('commands')}>Commands <kbd>/</kbd></button>
                  <button className="hud-save" onClick={saveWorld}>Save</button>
                  <button className="hud-title" onClick={returnToTitle}>Title</button>
                </div>
              </header>
              <div className="coordinates">XYZ&nbsp; {hud.position.x.toFixed(1)} / {hud.position.y.toFixed(1)} / {hud.position.z.toFixed(1)}</div>
              <div className="dimension-status" data-testid="dimension-status">
                <strong>{dimensionName(hud.dimension)}</strong>
                <span>{hud.biome.replaceAll('_', ' ')} · {hud.quality} graphics · {hud.perspective} view</span>
                {hud.mode === 'survival' ? <span>Lv {hud.level} · {hud.experience} XP · Armor {hud.armor}</span> : null}
              </div>
              <div className="crosshair" aria-hidden="true"><i /><i /></div>
              {hud.mobTarget ? (
                <div className="mob-target" role="status">
                  <span>{hud.mobTarget.name}</span>
                  <div className="mob-health-track"><i style={{ width: `${(hud.mobTarget.health / hud.mobTarget.maxHealth) * 100}%` }} /></div>
                  <small>{hud.mobTarget.health}/{hud.mobTarget.maxHealth}</small>
                </div>
              ) : hud.targetName ? <div className="target-label">{hud.targetName}</div> : null}
              {hud.miningProgress > 0 ? <div className="mining-bar"><span style={{ width: `${hud.miningProgress * 100}%` }} /></div> : null}
              <div className={`stats-panel ${hud.mode}`}>
                {hud.mode === 'survival' ? <>
                  <div className="stat-row"><span className="stat-symbol health-symbol" aria-hidden="true">♥</span><StatusPips value={hud.health} kind="health" /><b>{hud.health}</b></div>
                  <div className="stat-row"><span className="stat-symbol hunger-symbol" aria-hidden="true">◆</span><StatusPips value={hud.hunger} kind="hunger" /><b>{hud.hunger}</b></div>
                </> : <div className="creative-badge">CREATIVE · FLY WITH F</div>}
              </div>
              <div className="selected-block">{selectedName} <span>{hud.mode.toUpperCase()}</span></div>
              <div className="hotbar" aria-label="Hotbar">
                {hud.hotbar.map((item, index) => (
                  <button
                    key={index}
                    className={`hotbar-slot ${index === hud.selectedSlot ? 'selected' : ''} ${item.id === 0 ? 'empty' : ''}`}
                    onClick={() => gameRef.current?.selectSlot(index)}
                    title={item.id ? getItemName(item.id) : 'Empty'}
                    aria-label={`Hotbar slot ${index + 1}: ${item.id ? getItemName(item.id) : 'Empty'}`}
                  >
                    <span className="slot-number">{index + 1}</span>
                    {item.id ? <BlockIcon id={item.id} /> : null}
                    {hud.mode === 'survival' && item.id ? <b>{item.count}</b> : null}
                    {item.durability !== undefined ? <small className="durability-label">{item.durability}</small> : null}
                  </button>
                ))}
              </div>
              <div className="hud-footer">
                <span>WASD move · Space jump · Left click hit / mine · Right click place · E inventory · / commands</span>
                <span>{hud.fps} FPS · {hud.chunks} chunks</span>
              </div>
              {hud.fallbackLook && !hud.pointerLocked ? <div className="fallback-hint">Mouse capture unavailable · move over the world to look · click to retry</div> : null}
            </div>
          ) : null}

          {panel === 'inventory' && hud ? (
            <div className="panel-backdrop" onClick={() => changePanel(null)}>
              <section className="game-panel inventory-panel" onClick={(event) => event.stopPropagation()}>
                <div className="panel-heading"><div><p className="eyebrow">BACKPACK</p><h2>Inventory</h2></div><button className="close-button" onClick={() => changePanel(null)} aria-label="Close inventory">×</button></div>
                <p className="panel-description">Select an item to put it in hotbar slot <strong>{hud.selectedSlot + 1}</strong>. {hud.mode === 'creative' ? 'Creative blocks are unlimited.' : 'Mined blocks appear here.'}</p>
                {hud.mode === 'creative' ? (
                  <div className="block-palette">
                    {PLACEABLE_BLOCKS.map((id) => <button key={id} onClick={() => chooseBlock(id)} title={getBlock(id).name}><BlockIcon id={id} /><span>{getBlock(id).name}</span></button>)}
                  </div>
                ) : (
                  <div className="inventory-grid">
                    {Array.from({ length: 36 }, (_, index) => {
                      const item = hud.inventory[index];
                      const filled = Boolean(item?.id && item.count > 0);
                      const definition = filled && item ? getItem(item.id) : undefined;
                      return <div key={index} className={`inventory-slot ${filled ? 'filled' : 'empty'}`}>
                        <button className="inventory-select" disabled={!filled} onClick={() => filled && item && chooseBlock(item.id)} aria-label={filled && item ? `${getItemName(item.id)}, ${item.count}` : `Inventory slot ${index + 1}, empty`}>
                          {filled && item ? <><BlockIcon id={item.id} /><span>{getItemName(item.id)}</span><b>{item.count}</b></> : <span className="slot-index">{index + 1}</span>}
                        </button>
                        {definition?.kind === 'armor' ? <button className="equip-button" onClick={() => { gameRef.current?.equipItem(item.id); setHud(gameRef.current?.getHud() ?? null); }}>Equip</button> : null}
                        {item?.durability !== undefined ? <small className="inventory-durability">{item.durability} uses</small> : null}
                      </div>;
                    })}
                  </div>
                )}
                <div className="section-heading"><h3>Crafting</h3><span>{hud.mode === 'survival' ? 'Gather ingredients to craft' : 'Creative mode has unlimited ingredients'}</span></div>
                <div className="recipe-list">
                  {ALL_RECIPES.map((recipe) => <div className="recipe-row" key={recipe.id} data-recipe={recipe.id}>
                    <div className="recipe-inputs" aria-hidden="true">{recipe.inputs.map((input) => <BlockIcon key={input.id} id={input.id} />)}</div>
                    <div className="recipe-copy"><strong>{recipe.name}</strong><small>{recipe.inputs.map((input) => `${getItemName(input.id)} ×${input.count}`).join(' + ')}{recipe.station ? ` · ${recipe.station.replace('_', ' ')}` : ''}</small></div>
                    <button onClick={() => craft(recipe.id)}>Craft</button>
                  </div>)}
                </div>
              </section>
            </div>
          ) : null}

          {(panel === 'chest' || panel === 'furnace') && hud?.container ? (
            <div className="panel-backdrop" onClick={() => { gameRef.current?.closeContainer(); changePanel(null); }}>
              <section className="game-panel container-panel" onClick={(event) => event.stopPropagation()}>
                <div className="panel-heading"><div><p className="eyebrow">STORAGE</p><h2>{panel === 'chest' ? 'Chest' : 'Furnace'}</h2></div><button className="close-button" onClick={() => { gameRef.current?.closeContainer(); changePanel(null); }} aria-label="Close container">×</button></div>
                {panel === 'chest' ? <>
                  <p className="panel-description">Store items in this chest or take them back. Its contents are saved with this dimension.</p>
                  <div className="container-columns">
                    <div><h3>Backpack</h3><div className="container-item-list" data-container="backpack">
                      {hud.inventory.map((item, index) => item.id && item.count > 0 ? <button className="container-item" key={index} onClick={() => { gameRef.current?.storeInContainer(item.id); setHud(gameRef.current?.getHud() ?? null); }}><BlockIcon id={item.id} /><span>{getItemName(item.id)} ×{item.count}</span><b>Store</b></button> : null)}
                    </div></div>
                    <div><h3>Chest</h3><div className="container-item-list" data-container="chest">
                      {Object.entries(hud.container.items).map(([id, count]) => <button className="container-item" key={id} onClick={() => { gameRef.current?.takeFromContainer(Number(id)); setHud(gameRef.current?.getHud() ?? null); }}><BlockIcon id={Number(id)} /><span>{getItemName(Number(id))} ×{count}</span><b>Take</b></button>)}
                      {Object.keys(hud.container.items).length === 0 ? <p className="empty-container">Empty chest</p> : null}
                    </div></div>
                  </div>
                </> : <>
                  <p className="panel-description">Load one smeltable item and one fuel item. The furnace finishes on its own; collect the output when it is ready.</p>
                  <div className="furnace-status" data-container="furnace-status">
                    <span>Input: <strong>{hud.container.input ? getItemName(hud.container.input) : 'Empty'}</strong></span>
                    <span>Fuel: <strong>{hud.container.fuel ? getItemName(hud.container.fuel) : 'Empty'}</strong></span>
                    <span>Output: <strong>{hud.container.output ? getItemName(hud.container.output) : 'Empty'}</strong></span>
                    <div className="furnace-progress"><i style={{ width: `${Math.min(100, hud.container.progress * 25)}%` }} /></div>
                    <small>{hud.container.progress.toFixed(1)}s smelting progress</small>
                  </div>
                  <button className="secondary-button collect-button" disabled={!hud.container.output} onClick={() => { gameRef.current?.collectFurnaceOutput(); setHud(gameRef.current?.getHud() ?? null); }}>Collect output</button>
                  <h3>Load from backpack</h3>
                  <div className="container-item-list furnace-load-list" data-container="load">
                    {hud.inventory.map((item, index) => item.id && item.count > 0 ? <div className="container-item" key={index}><BlockIcon id={item.id} /><span>{getItemName(item.id)} ×{item.count}</span><button onClick={() => { gameRef.current?.loadFurnaceInput(item.id); setHud(gameRef.current?.getHud() ?? null); }}>Input</button><button onClick={() => { gameRef.current?.loadFurnaceFuel(item.id); setHud(gameRef.current?.getHud() ?? null); }}>Fuel</button></div> : null)}
                  </div>
                </>}
              </section>
            </div>
          ) : null}

          {panel === 'settings' && hud ? (
            <div className="panel-backdrop" onClick={() => changePanel(null)}>
              <section className="game-panel settings-panel" onClick={(event) => event.stopPropagation()}>
                <div className="panel-heading"><div><p className="eyebrow">OPTIONS</p><h2>Settings</h2></div><button className="close-button" onClick={() => changePanel(null)} aria-label="Close settings">×</button></div>
                <div className="setting-group"><label>Game mode</label><div className="segmented"><button className={hud.mode === 'creative' ? 'active' : ''} onClick={() => updateMode('creative')}>Creative</button><button className={hud.mode === 'survival' ? 'active' : ''} onClick={() => updateMode('survival')}>Survival</button></div></div>
                <div className="setting-group"><label>Render distance <strong>{renderDistance}</strong></label><input type="range" min="1" max="4" value={renderDistance} onChange={(event) => { const value = Number(event.target.value); setRenderDistance(value); gameRef.current?.setRenderDistance(value); }} /><small>Higher values show more terrain and use more GPU resources.</small></div>
                <div className="setting-group"><label>Graphics quality</label><div className="segmented graphics-quality">{(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((quality) => <button key={quality} className={hud.quality === quality ? 'active' : ''} onClick={() => { gameRef.current?.setGraphicsQuality(quality); setRenderDistance(quality === 'low' ? 1 : quality === 'medium' ? 2 : quality === 'high' ? 3 : 4); setHud(gameRef.current?.getHud() ?? null); }}>{quality}</button>)}</div><small>Low saves GPU work; Ultra raises resolution, distance, and shadow quality.</small></div>
                <div className="setting-group"><label>Perspective</label><button className="secondary-button" onClick={() => { gameRef.current?.cyclePerspective(); setHud(gameRef.current?.getHud() ?? null); }}>Cycle view · {hud.perspective} (F5)</button></div>
                <div className="settings-actions"><button className="secondary-button" onClick={saveWorld}>Save world</button><button className="text-button" onClick={returnToTitle}>Return to title</button></div>
              </section>
            </div>
          ) : null}

          {isTouch && !panel && hud && !error ? <div className="touch-controls">
            <button onPointerDown={() => gameRef.current?.touchJump()}>JUMP</button>
            <button onPointerDown={(event) => { event.preventDefault(); gameRef.current?.touchBreak(); }} onPointerUp={() => gameRef.current?.touchRelease()} onPointerCancel={() => gameRef.current?.touchRelease()} onPointerLeave={() => gameRef.current?.touchRelease()}>HIT</button>
            <button onPointerDown={() => gameRef.current?.touchPlace()}>PLACE</button>
          </div> : null}
        </>
      ) : null}

      {panel === 'rules' ? (
        <div className="panel-backdrop" onClick={() => changePanel(null)}>
          <section className="game-panel rules-panel" onClick={(event) => event.stopPropagation()}>
            <div className="panel-heading"><div><p className="eyebrow">FIELD GUIDE</p><h2>Rules & Commands</h2></div><button className="close-button" onClick={() => changePanel(null)} aria-label="Close rules">×</button></div>
            <p className="panel-description">The rules for this original local sandbox, plus its supported command reference.</p>
            <div className="rules-grid">
              {GAME_RULES.map((rule) => <article className="rule-card" key={rule.title}><h3>{rule.title}</h3><p>{rule.description}</p></article>)}
            </div>
            <div className="section-heading"><h3>Command reference</h3><span>Press / or T in game</span></div>
            <div className="command-reference">
              {COMMAND_REFERENCE.map((command) => <div className="command-reference-row" key={command.name}><code>{command.usage}</code><span>{command.description}</span></div>)}
            </div>
            <p className="panel-description command-note">These commands are implemented by Voxel World; not every vanilla command is included.</p>
          </section>
        </div>
      ) : null}

      {panel === 'commands' && started && hud ? (
        <div className="panel-backdrop command-backdrop" onClick={() => changePanel(null)}>
          <section className="command-console" onClick={(event) => event.stopPropagation()}>
            <div className="command-console-heading"><span>COMMAND CONSOLE</span><button className="close-button" onClick={() => changePanel(null)} aria-label="Close command console">×</button></div>
            <div className="command-output" aria-live="polite">
              {commandLines.length === 0 ? <p className="command-welcome">Type <strong>/help</strong> for commands, or <strong>/rules</strong> for the world rules.</p> : commandLines.map((line, index) => (
                <div className={`command-line ${line.ok ? 'success' : 'error'}`} key={index}>
                  <div className="command-entry">&gt; {line.command}</div>
                  <div className="command-response">{line.message}</div>
                </div>
              ))}
            </div>
            <form className="command-form" onSubmit={runCommand}>
              <span aria-hidden="true">&gt;</span>
              <input
                ref={commandInputRef}
                value={commandInput}
                onChange={(event) => setCommandInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    changePanel(null);
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    if (commandHistory.length === 0) return;
                    const next = historyIndex < 0 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
                    setHistoryIndex(next);
                    setCommandInput(commandHistory[next]);
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    if (historyIndex < 0) return;
                    const next = historyIndex + 1;
                    if (next >= commandHistory.length) {
                      setHistoryIndex(-1);
                      setCommandInput('');
                    } else {
                      setHistoryIndex(next);
                      setCommandInput(commandHistory[next]);
                    }
                  }
                }}
                placeholder="/help"
                aria-label="Command"
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              <button type="submit">Run</button>
            </form>
            <div className="command-hint">Enter run · ↑/↓ history · Esc close</div>
          </section>
        </div>
      ) : null}
      {notice ? <div className="toast" role="status">{notice}</div> : null}
    </main>
  );
}
