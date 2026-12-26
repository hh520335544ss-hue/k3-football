"use client";

import { useEffect, useMemo, useState } from "react";
import { formatSingaporeClock } from "@/lib/time";
import { convertOddsTable, parseOddsInput } from "@/lib/odds";
import { watchSummary } from "@/lib/catalog";
import type { AlertRule, AppSettings, OddsFormat, RefreshInterval, WatchEntry } from "@/lib/types";
import { APP_NAME, APP_VERSION } from "@/lib/version";
import { telegramHaptic, telegramUserBadge } from "@/lib/telegram";
import { ShortcutArt } from "@/components/SportArt";
import { safeFetchJson } from "@/lib/safe-fetch";

interface SourceStatus {
  apiFootball: boolean;
  apiSports: boolean;
  pandascore: boolean;
  betsapi: boolean;
  sports: Record<string, string>;
}

type Panel = "none" | "source" | "odds" | "refresh" | "demo" | "theme" | "alerts" | "convert" | "watch";

export function ProfileTab({
  settings,
  stars,
  alerts,
  watch,
  updatedAt,
  swVersion,
  panel,
  onPanel,
  onChange,
  onCheckUpdate,
  onOpenWatch,
  onOpenFavorites,
}: {
  settings: AppSettings;
  stars: string[];
  alerts: AlertRule[];
  watch: WatchEntry[];
  updatedAt: string;
  swVersion: string;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  onChange: (settings: AppSettings) => void;
  onCheckUpdate: () => void;
  onOpenWatch: () => void;
  onOpenFavorites: () => void;
}) {
  const summary = watchSummary(watch);
  const [euro, setEuro] = useState("1.90");
  const [sources, setSources] = useState<SourceStatus | null>(null);
  const [tgBadge, setTgBadge] = useState("");
  const [clock, setClock] = useState("");
  const table = useMemo(() => {
    const eu = parseOddsInput(euro, "EU");
    return eu ? convertOddsTable(eu) : null;
  }, [euro]);

  useEffect(() => {
    setTgBadge(telegramUserBadge());
    setClock(formatSingaporeClock());
    const timer = window.setInterval(() => setClock(formatSingaporeClock()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (panel !== "source") return;
    let cancelled = false;
    safeFetchJson<SourceStatus & { ok?: boolean }>("/api/sources", { cache: "no-store" }, "数据源状态暂时无法读取")
      .then((json) => {
        if (!cancelled && json.ok) setSources(json);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [panel]);

  const localFootball = Boolean(settings.apiFootballKey.trim());
  const localSports = Boolean(settings.apiSportsKey.trim());
  const localPanda = Boolean(settings.pandascoreKey.trim());
  const localBets = Boolean(settings.betsapiToken.trim());
  const sportStatus = [
    ["足球", sources?.apiFootball || localFootball ? "全网实时源可接入" : "免费公开源 LiveScore + ESPN"],
    ["篮球", sources?.apiSports || localSports ? "全球篮球可接入" : "免费公开源 LiveScore + ESPN"],
    ["电竞", sources?.pandascore || localPanda ? "已接通" : "待配置 PandaScore"],
    ["网球", "免费公开源 ATP / WTA"],
    ["棒球", sources?.apiSports || localSports ? "全球棒球可接入" : "免费公开源 MLB"],
    ["排球", sources?.apiSports || localSports ? "全球排球可接入" : "免费公开源大学排球"],
    ["乒乓球", sources?.betsapi || localBets ? "已接通" : "待配置 BetsAPI"],
    ["羽毛球", sources?.betsapi || localBets ? "已接通" : "待配置 BetsAPI"],
  ] as const;

  return (
    <div className="profile-tab">
      <header className="profile-hero">
        <div className="profile-top">
          <span className="sync-badge">{updatedAt ? `已同步 ${updatedAt}` : "等待同步"}</span>
          <button className="settings-pill" onClick={() => onPanel(panel === "source" ? "none" : "source")}>设置</button>
        </div>
        <div className="profile-user">
          <div className="avatar"><img className="brand-logo" src="/brand/k3-crown-logo.png" alt={APP_NAME} width={54} height={54} /></div>
          <div>
            <b>{APP_NAME}</b>
            <p>本机记录 · {clock || "新加坡·北京时间"}</p>
            {tgBadge ? <p className="tg-user-badge">{tgBadge}</p> : null}
          </div>
        </div>
      </header>

      <div className="profile-stats">
        <div>
          <span>关注场次</span>
          <b>{stars.length}</b>
        </div>
        <div>
          <span>皇冠盯盘胜率</span>
          <b>{summary.rate}</b>
          <em>{summary.total} 条记录</em>
        </div>
      </div>

      <div className="shortcut-row profile-shortcuts">
        {([
          ["watch", "盯盘记录", "watch"],
          ["alerts", "提醒规则", "rules"],
          ["convert", "盘口换算", "convert"],
          ["fav", "我的收藏", "fav"],
        ] as const).map(([id, label, art]) => (
          <button
            key={id}
            onClick={() => {
              if (id === "watch") onOpenWatch();
              else if (id === "fav") onOpenFavorites();
              else onPanel(id);
            }}
          >
            <ShortcutArt name={art} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <button className="rank-banner" onClick={() => onPanel("source")}>
        <span>皇冠盘口与数据源配置</span>
        <em>去设置</em>
      </button>

      <div className="menu-list">
        <button onClick={() => onPanel(panel === "source" ? "none" : "source")}><span>数据源与 API 配置</span><em>›</em></button>
        <button onClick={() => onPanel(panel === "odds" ? "none" : "odds")}><span>盘口格式</span><em>{settings.oddsFormat}</em></button>
        <button onClick={() => onPanel(panel === "refresh" ? "none" : "refresh")}><span>刷新频率与提示音</span><em>{settings.refreshSec}秒</em></button>
        <button onClick={() => onPanel(panel === "demo" ? "none" : "demo")}><span>演练模式</span><em>{settings.demoMode ? "开" : "关"}</em></button>
        <button onClick={() => onPanel(panel === "theme" ? "none" : "theme")}><span>深色模式</span><em>{settings.theme === "dark" ? "深色" : "浅色"}</em></button>
        <button onClick={onCheckUpdate}><span>版本 {APP_VERSION} · 检查更新 / 刷新数据</span><em>›</em></button>
      </div>

      {panel === "source" && (
        <div className="cardbox profile-panel">
          <h3>数据源设置</h3>
          <p className="muted">可选密钥只保存在本机，或由服务器环境变量提供。未配置时足球、篮球、网球、棒球和排球仍走免费公开源，不会显示虚构比赛。</p>
          <div className="source-status">
            {sportStatus.map(([label, status]) => (
              <div key={label}>
                <span>{label}</span>
                <em className={status.startsWith("待配置") ? "wait" : "ok"}>{status}</em>
              </div>
            ))}
          </div>
          <div className="field">
            <label>足球数据源</label>
            <select value={settings.provider} onChange={(e) => onChange({ ...settings, provider: e.target.value as AppSettings["provider"] })}>
              <option value="auto">自动（有密钥走全网源，否则 LiveScore + ESPN）</option>
              <option value="espn">ESPN 公开比分</option>
              <option value="api-football">API-Football</option>
              <option value="custom">自定义 JSON 接口</option>
            </select>
          </div>
          <div className="field">
            <label>API_FOOTBALL_KEY / API-Football 密钥</label>
            <input value={settings.apiFootballKey} onChange={(e) => onChange({ ...settings, apiFootballKey: e.target.value })} autoComplete="off" placeholder="可选，全球足球直播" />
          </div>
          <div className="field">
            <label>API_SPORTS_KEY / API-Sports 密钥</label>
            <input value={settings.apiSportsKey} onChange={(e) => onChange({ ...settings, apiSportsKey: e.target.value })} autoComplete="off" placeholder="可选，篮球 / 棒球 / 排球" />
          </div>
          <div className="field">
            <label>PANDASCORE_API_KEY / 电竞密钥</label>
            <input value={settings.pandascoreKey} onChange={(e) => onChange({ ...settings, pandascoreKey: e.target.value })} autoComplete="off" placeholder="可选，LOL / CS2 / Dota 2 / 无畏契约" />
          </div>
          <div className="field">
            <label>BETSAPI_TOKEN / 皇冠盘口、乒乓球与羽毛球</label>
            <input value={settings.betsapiToken} onChange={(e) => onChange({ ...settings, betsapiToken: e.target.value })} autoComplete="off" placeholder="可选，BetsAPI Token" />
          </div>
          <div className="field">
            <label>自定义 JSON 接口</label>
            <input value={settings.customJsonUrl} onChange={(e) => onChange({ ...settings, customJsonUrl: e.target.value })} placeholder="https://example.com/matches.json" />
          </div>
        </div>
      )}

      {panel === "odds" && (
        <div className="cardbox profile-panel">
          <h3>盘口格式</h3>
          <div className="theme-toggle">
            {(["HK", "MY", "EU"] as OddsFormat[]).map((fmt) => (
              <button key={fmt} className={settings.oddsFormat === fmt ? "on" : ""} onClick={() => { telegramHaptic("selection"); onChange({ ...settings, oddsFormat: fmt }); }}>
                {fmt === "HK" ? "香港盘" : fmt === "MY" ? "马来盘" : "欧洲盘"}
              </button>
            ))}
          </div>
        </div>
      )}

      {panel === "refresh" && (
        <div className="cardbox profile-panel">
          <h3>刷新频率与提示音</h3>
          <div className="field">
            <label>自动刷新间隔</label>
            <select value={settings.refreshSec} onChange={(e) => onChange({ ...settings, refreshSec: Number(e.target.value) as RefreshInterval })}>
              <option value={10}>10 秒</option>
              <option value={15}>15 秒</option>
              <option value={30}>30 秒</option>
              <option value={60}>60 秒</option>
            </select>
          </div>
          <label className="field"><span><input type="checkbox" checked={settings.goalPopup !== false} onChange={(e) => onChange({ ...settings, goalPopup: e.target.checked, goalSound: e.target.checked })} /> 进球提示</span></label>
          <label className="field"><span><input type="checkbox" checked={settings.redPopup !== false} onChange={(e) => onChange({ ...settings, redPopup: e.target.checked, redSound: e.target.checked })} /> 红牌提示</span></label>
          <label className="field"><span><input type="checkbox" checked={settings.cornerPopup !== false} onChange={(e) => onChange({ ...settings, cornerPopup: e.target.checked })} /> 角球提示</span></label>
          <div className="alert-scope" role="group" aria-label="提醒范围">
            <span>提醒范围</span>
            {([["stars", "仅关注"], ["major", "仅主流"], ["all", "全部"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={settings.alertMode === id ? "on" : ""} onClick={() => onChange({ ...settings, alertMode: id, alertsOnlyStars: id === "stars", sound: settings.sound })}>{label}</button>
            ))}
          </div>
          <label className="field"><span><input type="checkbox" checked={settings.sound} onChange={(e) => onChange({ ...settings, sound: e.target.checked, alertMode: e.target.checked ? (settings.alertMode === "mute" ? "stars" : settings.alertMode) : "mute" })} /> 提示音开关</span></label>
          <label className="field"><span><input type="checkbox" checked={settings.pinStars !== false} onChange={(e) => onChange({ ...settings, pinStars: e.target.checked })} /> 关注场次置顶显示</span></label>
          <label className="field">
            <span>
              <input
                type="checkbox"
                checked={settings.notifications}
                onChange={async (e) => {
                  const on = e.target.checked;
                  if (on && "Notification" in window) await Notification.requestPermission();
                  onChange({ ...settings, notifications: on });
                }}
              /> 系统通知
            </span>
          </label>
        </div>
      )}

      {panel === "demo" && (
        <div className="cardbox profile-panel">
          <h3>演练模式</h3>
          <label className="field"><span><input type="checkbox" checked={settings.demoMode} onChange={(e) => onChange({ ...settings, demoMode: e.target.checked })} /> 打开模拟滚球，便于测试提醒</span></label>
          <button type="button" className="primary" onClick={() => window.dispatchEvent(new CustomEvent("k3-preview-goal", { detail: { side: "home" } }))}>预览进球特效</button>
        </div>
      )}

      {panel === "theme" && (
        <div className="cardbox profile-panel">
          <h3>深色模式</h3>
          <div className="theme-toggle">
            <button className={settings.theme !== "dark" ? "on" : ""} onClick={() => onChange({ ...settings, theme: "light" })}>浅色</button>
            <button className={settings.theme === "dark" ? "on" : ""} onClick={() => onChange({ ...settings, theme: "dark" })}>深色</button>
          </div>
        </div>
      )}

      {panel === "alerts" && (
        <div className="cardbox profile-panel">
          <h3>提醒规则</h3>
          {alerts.length === 0 && <p className="muted">还没有提醒。打开一场比赛即可设置进球、半场或分钟条件。</p>}
          {alerts.map((rule) => (
            <p key={rule.id} className="muted">
              比赛 {rule.matchId} · {rule.goal ? "进球 " : ""}{rule.halfTime ? "半场 " : ""}
              {rule.minuteFrom != null ? `${rule.minuteFrom}-${rule.minuteTo}分钟` : ""}
              {rule.enabled ? "" : " · 已关闭"}
            </p>
          ))}
        </div>
      )}

      {panel === "convert" && (
        <div className="cardbox profile-panel">
          <h3>盘口换算</h3>
          <div className="field">
            <label>欧洲盘水位</label>
            <input value={euro} onChange={(e) => setEuro(e.target.value)} />
          </div>
          {table ? <p>港 {table.hk} · 马 {table.my} · 欧 {table.eu} · 隐含概率 {table.implied}</p> : <p className="muted">请输入大于 1 的欧洲盘水位</p>}
        </div>
      )}

      <p className="profile-foot">{APP_NAME} {APP_VERSION} · Service Worker {swVersion} · 上次更新 {updatedAt || "尚未刷新"}</p>
    </div>
  );
}

export type { Panel as ProfilePanel };
