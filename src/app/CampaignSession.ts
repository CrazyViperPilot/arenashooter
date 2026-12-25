// What a match of the campaign has besides the others (docs/campaign): the radio with its panel, the Core, and the screen after it.
// GameSession owns one of these in the campaign and none in every other mode.
import type { Camera, Scene } from 'three';
import { radioOf } from '../config/radio';
import type { ChapterEntry, ChapterRecord } from '../config/campaignRecords';
import type { Settings } from '../config/settings';
import type { EventBus } from '../core/events';
import { BossView } from '../render/BossView';
import type { FxDirector } from '../render/effects/FxDirector';
import { botSlots } from '../sim/campaign';
import type { GameEvent } from '../sim/events';
import type { World } from '../sim/World';
import type { Announcements } from '../ui/Announcements';
import { CampaignResults } from '../ui/CampaignResults';
import type { ArenaPreviews } from '../ui/menu/previews';
import type { HudStyle } from '../ui/hud/tokens';
import type { PanelSurface } from '../ui/Panel';
import { RadioPanel } from '../ui/RadioPanel';
import type { AppAudio } from './AppAudio';
import { CampaignRadio } from './CampaignRadio';

export interface CampaignSessionDeps {
  scene: Scene;
  camera: Camera;
  world: World;
  bus: EventBus<GameEvent>;
  audio: AppAudio | null;
  getSettings: () => Settings;
  style: HudStyle;
  resolution: number;
  menuSurface?: PanelSurface;
  previews: ArenaPreviews | null;
  announcements: Announcements;
  fx: FxDirector;
}

export class CampaignSession {
  readonly panel: RadioPanel;
  readonly radio: CampaignRadio;
  readonly results: CampaignResults;
  /** Last chapter only. */
  readonly boss: BossView | null;
  /** Set by the App when it has stored the chapter. */
  own: { best: ChapterEntry; news: readonly ChapterRecord[] } | null = null;

  constructor(private readonly d: CampaignSessionDeps) {
    const chapter = d.world.config.chapter;
    this.panel = new RadioPanel(d.style, d.resolution);
    this.results = new CampaignResults(d.previews, d.menuSurface);
    d.announcements.campaign = { chapter, orbs: 1 + botSlots(d.world.config) };
    d.audio?.setRadio(radioOf(chapter));
    this.radio = new CampaignRadio(d.bus, chapter, {
      voice: () => d.audio?.radio ?? null,
      text: this.panel,
      language: () => d.getSettings().language,
      busy: () => (d.audio?.announcer?.currentLine ?? null) !== null,
    });
    this.boss = d.world.campaign?.core == null ? null : new BossView(d.scene, d.camera, d.world, d.world.campaign.core, d.bus, d.fx);
  }

  /** The chapter as it ended. */
  fill(kills: number, accuracy: number): void {
    const { world } = this.d, s = world.survival!, core = world.campaign!.core;
    this.results.setChapter({
      chapter: world.config.chapter, difficulty: world.config.difficulty, won: world.match.winner === 0, seconds: world.match.playTime,
      lives: s.lives, kills: Math.max(0, kills), accuracy, left: core === null ? s.def.count - s.down : Math.max(1, Math.ceil((core.actor.health / core.actor.maxHealth) * 100)), core: core !== null,
      news: this.own?.news ?? [], best: this.own?.best ?? null,
    });
  }

  dispose(): void {
    this.radio.dispose();
    this.d.audio?.setRadio([]);
    this.panel.mesh.removeFromParent();
    this.panel.dispose();
    this.results.dispose();
    this.boss?.dispose();
  }
}
