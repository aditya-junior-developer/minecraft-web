import { useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { PlayerState } from '../../shared/protocol';
import { getBlock } from '../../shared/blocks';
import { getItem, getItemName, RECIPES, type Recipe } from '../../shared/items';
import { countItem, type GameMode, type SurvivalState } from '../../shared/survival';
import type { ConnectionStatus } from '../game/WorldClient';
import type { EngineMetrics, GraphicsQuality } from '../game/Engine';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`logo ${compact ? 'logo-compact' : ''}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 7 55 20 32 33 9 20Z" fill="currentColor" opacity=".95" />
        <path d="m9 20 23 13v25L9 45Z" fill="currentColor" opacity=".55" />
        <path d="m55 20-23 13v25l23-13Z" fill="currentColor" opacity=".75" />
      </svg>
      <span>STRATA</span>
    </div>
  );
}

interface StartScreenProps {
  worldName: string;
  seed: string;
  ready: boolean;
  status: ConnectionStatus;
  chunks: number;
  players: number;
  gameMode: GameMode;
  error: string | null;
  onEnter: () => void;
  onRetry: () => void;
}

export function StartScreen({ worldName, seed, ready, status, chunks, players, gameMode, error, onEnter, onRetry }: StartScreenProps) {
  return (
    <div className="start-screen">
      <section className="start-card">
        <div className="eyebrow"><span className={`status-dot ${status}`} />{status === 'online' ? 'LIVE WORLD' : 'CONNECTING TO WORLD'}</div>
        <Logo />
        <h1>Shape a world.<br /><em>Leave your mark.</em></h1>
        <p className="start-copy">An original browser voxel world. Explore seeded terrain, gather your own palette, and build with other explorers in real time.</p>
        <div className="world-card">
          <div><span className="label">CURRENT WORLD</span><strong>{worldName}</strong></div>
          <div><span className="label">SEED</span><code>{seed}</code></div>
          <span className="persistent-badge">SERVER SAVED</span>
        </div>
        {error ? <div className="error-banner">{error} <button onClick={onRetry}>Retry</button></div> : null}
        <button className="primary-button enter-button" onClick={onEnter} disabled={!ready || status !== 'online'}>
          <span>{ready ? `Enter ${worldName}` : 'Preparing terrain…'}</span><span aria-hidden="true">↗</span>
        </button>
        <div className="start-meta">
          <span>{chunks} chunks rendered</span><span>{players} explorer{players === 1 ? '' : 's'} online</span><span>{gameMode === 'creative' ? 'Creative mode' : 'Survival mode'}</span>
        </div>
      </section>
      <aside className="start-aside">
        <div className="aside-rule" />
        <span className="label">THE WORLD IS THE INTERFACE</span>
        <h2>Build without<br />boundaries.</h2>
        <p>Your edits are validated by the game server and written to persistent PostgreSQL storage.</p>
        <div className="control-list">
          <div><kbd>W A S D</kbd><span>Move</span></div>
          <div><kbd>MOUSE</kbd><span>Look &amp; aim</span></div>
          <div><kbd>LMB / RMB</kbd><span>Break / place</span></div>
          <div><kbd>E</kbd><span>Block inventory</span></div>
        </div>
        <div className="aside-note">No installation. No downloaded world. Just your browser.</div>
      </aside>
    </div>
  );
}

interface HudProps {
  worldName: string;
  status: ConnectionStatus;
  players: PlayerState[];
  hotbar: number[];
  selectedSlot: number;
  targetName: string | null;
  metrics: EngineMetrics;
  thirdPerson: boolean;
  pointerLocked: boolean;
  showCapture: boolean;
  fallbackLook: boolean;
  isTouch: boolean;
  survival: SurvivalState;
  gameMode: GameMode;
  iconForItem: (item: number) => string;
  onRespawn: () => void;
  onSelectSlot: (slot: number) => void;
  onInventory: () => void;
  onSettings: () => void;
  onChat: () => void;
  onTitle: () => void;
}

export function Hud({ worldName, status, players, hotbar, selectedSlot, targetName, metrics, thirdPerson, pointerLocked, showCapture, fallbackLook, isTouch, survival, gameMode, iconForItem, onRespawn, onSelectSlot, onInventory, onSettings, onChat, onTitle }: HudProps) {
  return (
    <>
      <header className="game-header">
        <Logo compact />
        <div className="world-pill"><span className={`status-dot ${status}`} />{worldName}<span className="pill-divider" />ORIGIN</div>
        <div className="header-actions">
          <button className="text-button" onClick={onChat}>Chat <kbd>T</kbd></button>
          <button className="text-button" onClick={onInventory}>Blocks <kbd>E</kbd></button>
          <button className="icon-button" onClick={onSettings} aria-label="Open settings">⚙</button>
          <button className="text-button title-button" onClick={onTitle}>Title</button>
        </div>
      </header>
      <div className="player-presence">
        <span className="label">IN THIS WORLD</span>
        <strong>{players.length + 1} online</strong>
        <div>{players.slice(0, 3).map((player) => <span key={player.id}>{player.name}</span>)}</div>
      </div>
      <div className="crosshair" aria-hidden="true"><i /><i /></div>
      {targetName ? <div className="target-label">{targetName}</div> : null}
      {showCapture && !pointerLocked && !isTouch ? <button className="resume-capture" onClick={() => window.dispatchEvent(new Event('strata:capture'))}>Click world to capture mouse</button> : null}
      {fallbackLook ? <div className="fallback-hint">Mouse capture unavailable · move over the world to look · Esc to pause</div> : null}
      <div className="vitals" aria-label="Survival statistics">
        <div className="vital health"><span>HEALTH</span><div><i style={{ width: `${survival.health / 20 * 100}%` }} /></div><strong>{Math.ceil(survival.health)}</strong></div>
        <div className="vital hunger"><span>HUNGER</span><div><i style={{ width: `${survival.hunger / 20 * 100}%` }} /></div><strong>{Math.ceil(survival.hunger)}</strong></div>
        <div className="vital xp"><span>LEVEL {survival.level}</span><div><i style={{ width: `${Math.min(100, survival.xp / (survival.level * 100) * 100)}%` }} /></div><strong>{survival.xp} XP</strong></div>
      </div>
      {survival.health <= 0 ? <div className="death-overlay"><section><span className="eyebrow">YOU DIED</span><h2>The world remembers.</h2><p>Respawn at the world spawn. Your persistent inventory is kept for this private test world.</p><button className="primary-button" onClick={onRespawn}>Respawn</button></section></div> : null}
      <div className="hotbar-wrap">
        <div className="selected-block-name">{hotbar[selectedSlot] ? <ItemName item={hotbar[selectedSlot]} /> : ''}<span>{gameMode === 'creative' ? 'CREATIVE · ∞' : `SLOT ${selectedSlot + 1} · ${survival.inventory[selectedSlot]?.count ?? 0}`}</span></div>
        <div className="hotbar">
          {hotbar.map((item, index) => (
            <button key={index} className={`hotbar-slot ${selectedSlot === index ? 'selected' : ''}`} onClick={() => onSelectSlot(index)} aria-label={`Hotbar slot ${index + 1}`}>
              <span className="slot-number">{index + 1}</span>
              {item ? <img src={iconForItem(item)} alt="" draggable="false" /> : null}
              {gameMode !== 'creative' && survival.inventory[index]?.count ? <span className="slot-count">{survival.inventory[index]?.count}</span> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="game-footer">
        <div className="control-hint"><kbd>WASD</kbd> move <kbd>SPACE</kbd> jump <kbd>F</kbd> fly <kbd>V</kbd> view <span>·</span> <kbd>ESC</kbd> pause</div>
        <div className="metrics"><span>{metrics.fps} FPS</span><span>{metrics.chunks} chunks</span><span>{(metrics.triangles / 1000).toFixed(1)}k triangles</span>{thirdPerson ? <span>THIRD PERSON</span> : null}</div>
      </div>
    </>
  );
}

function ItemName({ item }: { item: number }) {
  return <>{getItemName(item)}</>;
}

interface InventoryPanelProps {
  blocks: number[];
  selectedSlot: number;
  gameMode: GameMode;
  survival: SurvivalState | null;
  iconForBlock: (block: number) => string;
  iconForItem: (item: number) => string;
  onSelect: (block: number) => void;
  onSelectSlot: (slot: number) => void;
  onUse: (slot: number) => void;
  onCraft: (recipeId: string) => void;
  onClose: () => void;
}

export function InventoryPanel({ blocks, selectedSlot, gameMode, survival, iconForBlock, iconForItem, onSelect, onSelectSlot, onUse, onCraft, onClose }: InventoryPanelProps) {
  const creative = gameMode === 'creative' || !survival;
  return (
    <div className="panel-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="game-panel inventory-panel">
        <div className="panel-heading"><div><span className="eyebrow">{creative ? 'CREATIVE INVENTORY' : 'SURVIVAL INVENTORY'}</span><h2>{creative ? 'Your block palette' : 'Pack, craft, survive'}</h2></div><button className="close-button" onClick={onClose} aria-label="Close inventory">×</button></div>
        {creative ? <>
          <p className="panel-description">Choose a block for hotbar slot <strong>{selectedSlot + 1}</strong>. Creative blocks are unlimited; every placement is still validated by the server.</p>
          <div className="inventory-grid">
            {blocks.map((block) => <button key={block} className="inventory-block" onClick={() => onSelect(block)}><img src={iconForBlock(block)} alt="" /><span>{blockName(block)}</span></button>)}
          </div>
        </> : <>
          <p className="panel-description">Select a hotbar slot with the item grid. Food and armor have a separate <strong>Use</strong> action; the server validates every consumption and equipment change.</p>
          <div className="inventory-grid survival-inventory">
            {survival.inventory.map((stack, index) => {
              const definition = stack ? getItem(stack.item) : null;
              const usable = definition?.kind === 'food' || definition?.kind === 'armor';
              return <div className="inventory-slot" key={index}>
                <button className={`inventory-block ${index === selectedSlot ? 'selected' : ''}`} onClick={() => index < 9 ? onSelectSlot(index) : usable ? onUse(index) : undefined} disabled={index >= 9 && !usable} aria-label={`Inventory slot ${index + 1}${stack ? `, ${getItemName(stack.item)}` : ', empty'}`}>
                  {stack ? <img src={iconForItem(stack.item)} alt="" /> : <span className="empty-slot">·</span>}
                  <span>{stack ? getItemName(stack.item) : `Slot ${index + 1}`}</span>
                  {stack ? <b>{stack.count}</b> : null}
                </button>
                {usable && index < 9 ? <button className="slot-use" onClick={() => onUse(index)}>Use</button> : null}
              </div>;
            })}
          </div>
          <div className="crafting-list"><div className="panel-heading"><div><span className="eyebrow">RECIPES</span><h3>Crafting &amp; smelting</h3></div></div>
            {RECIPES.map((recipe) => <RecipeRow key={recipe.id} recipe={recipe} survival={survival} onCraft={onCraft} />)}
          </div>
        </>}
        <div className="panel-footer"><span>Press E or Escape to return to the world</span><button className="secondary-button" onClick={onClose}>Done</button></div>
      </section>
    </div>
  );
}

function RecipeRow({ recipe, survival, onCraft }: { recipe: Recipe; survival: SurvivalState; onCraft: (recipeId: string) => void }) {
  const missing = recipe.inputs.some((input) => countItem(survival, input.item) < input.count);
  return <div className="recipe-row" data-recipe={recipe.id}>
    <div><strong>{getItemName(recipe.output.item)}</strong><small>{recipe.inputs.map((input) => `${input.count}× ${getItemName(input.item)}`).join(' + ')}{recipe.station ? ` · ${recipe.station.replace('_', ' ')}` : ''}</small></div>
    <button className="secondary-button" disabled={missing} onClick={() => onCraft(recipe.id)}>Craft</button>
  </div>;
}

export function blockName(block: number): string {
  return getBlock(block).name;
}

interface SettingsPanelProps {
  quality: GraphicsQuality;
  renderDistance: number;
  name: string;
  gameMode: GameMode;
  onQuality: (quality: GraphicsQuality) => void;
  onMode: (mode: GameMode) => void;
  onRenderDistance: (distance: number) => void;
  onName: (name: string) => void;
  onClose: () => void;
}

export function SettingsPanel({ quality, renderDistance, name, gameMode, onQuality, onMode, onRenderDistance, onName, onClose }: SettingsPanelProps) {
  const [draftName, setDraftName] = useState(name);
  const submit = (event: FormEvent) => { event.preventDefault(); onName(draftName); };
  return (
    <div className="panel-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="game-panel settings-panel">
        <div className="panel-heading"><div><span className="eyebrow">WORLD OPTIONS</span><h2>Make it yours</h2></div><button className="close-button" onClick={onClose}>×</button></div>
        <div className="setting-group"><label>Game mode</label><div className="segmented">{(['creative', 'survival'] as GameMode[]).map((value) => <button key={value} className={gameMode === value ? 'active' : ''} onClick={() => onMode(value)}>{value}</button>)}</div><small>Creative has unlimited blocks and flight. Survival uses persistent items, tools, health, hunger, and crafting.</small></div>
        <div className="setting-group"><label>Graphics quality</label><div className="segmented">{(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((value) => <button key={value} className={quality === value ? 'active' : ''} onClick={() => onQuality(value)}>{value}</button>)}</div><small>Ultra increases pixel ratio and shadow detail. Lower settings reduce GPU work.</small></div>
        <div className="setting-group"><label>Render distance <strong>{renderDistance} chunks</strong></label><input type="range" min="2" max="6" step="1" value={renderDistance} onChange={(event) => onRenderDistance(Number(event.target.value))} /><small>Nearby chunks are streamed and unloaded outside the active area.</small></div>
        <form className="setting-group name-form" onSubmit={submit}><label>Explorer name</label><div><input value={draftName} maxLength={24} onChange={(event) => setDraftName(event.target.value)} /><button className="secondary-button" type="submit">Save name</button></div><small>Guest profile stored by the game server. Accounts come in the next phase.</small></form>
        <div className="panel-footer"><span>Changes apply immediately</span><button className="secondary-button" onClick={onClose}>Done</button></div>
      </section>
    </div>
  );
}

interface PauseMenuProps {
  onResume: () => void;
  onSave: () => void;
  onSettings: () => void;
  onTitle: () => void;
  saved: boolean;
}

export function PauseMenu({ onResume, onSave, onSettings, onTitle, saved }: PauseMenuProps) {
  return (
    <div className="pause-backdrop"><section className="pause-card"><span className="eyebrow">WORLD PAUSED</span><h2>Take a breath.</h2><p>Your world edits are already persistent. Save now to flush your explorer position.</p><button className="primary-button" onClick={onResume}>Resume world <span>→</span></button><button className="secondary-button wide" onClick={onSave}>{saved ? 'Position saved ✓' : 'Save explorer position'}</button><button className="secondary-button wide" onClick={onSettings}>Graphics &amp; profile</button><button className="text-button wide" onClick={onTitle}>Return to title</button></section></div>
  );
}

interface ChatPanelProps {
  messages: Array<{ id: string; playerId: string; name: string; message: string; sentAt: number }>;
  onSend: (message: string) => void;
  onClose: () => void;
}

export function ChatPanel({ messages, onSend, onClose }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); if (!draft.trim()) return; onSend(draft); setDraft(''); };
  return (
    <div className="chat-panel"><div className="chat-history">{messages.slice(-7).map((message) => <div key={message.id}><strong>{message.name}</strong><span>{message.message}</span></div>)}{messages.length === 0 ? <p>No messages yet. Say hello to the world.</p> : null}</div><form onSubmit={submit}><input autoFocus value={draft} maxLength={200} placeholder="Message the world…" onChange={(event) => setDraft(event.target.value)} /><button className="primary-button" type="submit">Send</button><button className="close-button" type="button" onClick={onClose}>×</button></form></div>
  );
}

interface TouchControlsProps {
  onMove: (x: number, y: number) => void;
  onJump: () => void;
  onBreak: () => void;
  onPlace: () => void;
  onInventory: () => void;
}

export function TouchControls({ onMove, onJump, onBreak, onPlace, onInventory }: TouchControlsProps) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef(false);
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!active.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const radius = rect.width / 2;
    const length = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, length / radius) / length;
    const x = dx * scale; const y = dy * scale;
    setKnob({ x, y }); onMove(x / radius, -y / radius);
  };
  const end = () => { active.current = false; setKnob({ x: 0, y: 0 }); onMove(0, 0); };
  return (
    <div className="touch-controls">
      <div className="joystick" onPointerDown={(event) => { active.current = true; event.currentTarget.setPointerCapture(event.pointerId); move(event); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><span style={{ left: `calc(50% + ${knob.x}px)`, top: `calc(50% + ${knob.y}px)` }} /></div>
      <div className="touch-actions"><button onClick={onInventory}>Blocks</button><button className="touch-primary" onClick={onJump}>Jump</button><button onClick={onBreak}>Break</button><button onClick={onPlace}>Place</button></div>
    </div>
  );
}
