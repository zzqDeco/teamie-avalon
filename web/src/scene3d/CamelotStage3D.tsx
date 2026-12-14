import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CrownLeaderIcon, ExcaliburSealEmblem, ExpeditionShieldIcon } from "../icons";
import type { PlayerView, Role, SeatView } from "../types";
import {
  CamelotSceneEngine,
  type CameraPreset,
  type SeatProjection,
} from "./CamelotSceneEngine";
import { loadCamelotModelLibrary } from "./modelLibrary";

export interface CamelotStage3DProps {
  view: PlayerView;
  selectedTeam: number[];
  assassinTarget: number;
  hideIdentity: boolean;
  canPickTeam: boolean;
  canPickAssassin: boolean;
  isLight: boolean;
  seatColors: string[];
  roleTitles: Record<Role, string>;
  totalRingSlots: number;
  emptySeatCount: number;
  isSeatClickable: (s: SeatView) => boolean;
  onSeatClick: (s: SeatView) => void;
  onSwitchTo2D: () => void;
  onWebGLUnavailable: () => void;
  topOverlay?: ReactNode;
  bottomOverlay?: ReactNode;
}

export default function CamelotStage3D({
  view,
  selectedTeam,
  assassinTarget,
  hideIdentity,
  canPickTeam,
  canPickAssassin,
  isLight,
  seatColors,
  roleTitles,
  totalRingSlots,
  emptySeatCount,
  isSeatClickable,
  onSeatClick,
  onSwitchTo2D,
  onWebGLUnavailable,
  topOverlay,
  bottomOverlay,
}: CamelotStage3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const topHudRef = useRef<HTMLDivElement | null>(null);
  const bottomHudRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CamelotSceneEngine | null>(null);
  const tagNodesRef = useRef<Map<number, HTMLElement>>(new Map());
  const latestPropsRef = useRef({
    view,
    selectedTeam,
    assassinTarget,
    hideIdentity,
    canPickTeam,
    canPickAssassin,
    isLight,
    seatColors,
    onSeatClick,
  });
  latestPropsRef.current = {
    view,
    selectedTeam,
    assassinTarget,
    hideIdentity,
    canPickTeam,
    canPickAssassin,
    isLight,
    seatColors,
    onSeatClick,
  };

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("standard");
  const [hoveredSeat, setHoveredSeat] = useState<number | null>(null);
  const [modelsReady, setModelsReady] = useState(false);

  // Load CC0 sculpted GLB model library & mount imperative Three.js engine once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let engine: CamelotSceneEngine | null = null;

    void loadCamelotModelLibrary()
      .then((models) => {
        if (cancelled) return;
        const cur = latestPropsRef.current;
        engine = new CamelotSceneEngine(host, models, cur.isLight, {
          onSeatClick: (seatNum) => {
            const seatObj = latestPropsRef.current.view.seats.find((s) => s.seat === seatNum);
            if (seatObj) {
              latestPropsRef.current.onSeatClick(seatObj);
            }
          },
          onSeatHoverChange: (seatNum) => {
            setHoveredSeat(seatNum);
          },
          onProjectSeats: (projections: SeatProjection[]) => {
            const rectW = host.clientWidth || 600;
            const rectH = host.clientHeight || 460;
            const topHudH = topHudRef.current?.offsetHeight ?? 0;
            const bottomHudH = bottomHudRef.current?.offsetHeight ?? 0;
            for (const proj of projections) {
              const node = tagNodesRef.current.get(proj.seat);
              if (!node) continue;
              if (!proj.visible) {
                node.style.opacity = "0";
                node.style.pointerEvents = "none";
                continue;
              }
              const tagH = node.offsetHeight || 52;
              const tagW = node.offsetWidth || 128;
              const halfW = tagW / 2 + 10;
              const minY = topHudH + tagH + 22;
              const maxY = Math.max(minY + 12, rectH - bottomHudH - 22);
              const clampedX = Math.max(halfW, Math.min(rectW - halfW, proj.xPx));
              const clampedY = Math.max(minY, Math.min(maxY, proj.yPx - 12));
              node.style.opacity = "1";
              node.style.pointerEvents = "";
              node.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%) scale(${proj.depthScale.toFixed(3)})`;
            }
          },
          onContextLost: () => {
            onWebGLUnavailable();
          },
        });
        engineRef.current = engine;
        engine.updateState({
          view: cur.view,
          selectedTeam: cur.selectedTeam,
          assassinTarget: cur.assassinTarget,
          hideIdentity: cur.hideIdentity,
          canPickTeam: cur.canPickTeam,
          canPickAssassin: cur.canPickAssassin,
          isLight: cur.isLight,
          seatColors: cur.seatColors,
        });
        setModelsReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          onWebGLUnavailable();
        }
      });

    return () => {
      cancelled = true;
      engine?.dispose();
      engineRef.current = null;
    };
  }, [onWebGLUnavailable]);

  // Synchronize live Avalon state into the 3D scene
  useEffect(() => {
    engineRef.current?.updateState({
      view,
      selectedTeam,
      assassinTarget,
      hideIdentity,
      canPickTeam,
      canPickAssassin,
      isLight,
      seatColors,
    });
  }, [
    view,
    selectedTeam,
    assassinTarget,
    hideIdentity,
    canPickTeam,
    canPickAssassin,
    isLight,
    seatColors,
  ]);

  const handlePreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    engineRef.current?.setCameraPreset(preset);
  };

  const { you } = view;
  const visibleEvilSeats = you.privateVision?.visibleEvilSeats ?? [];
  const merlinCandidateSeats = you.privateVision?.merlinCandidateSeats ?? [];
  const knownEvilTeammates = you.privateVision?.evilTeammateSeats ?? [];

  const activeTeamSize = view.currentTeamSize ?? 2;

  return (
    <div className="av-stage3d-shell">
      {/* Three.js Full-Bleed WebGL Canvas Host */}
      <div
        ref={hostRef}
        className="av-stage3d-canvas-host"
        role="region"
        aria-label="阿瓦隆 3D 卡美洛圆桌圣殿（支持拖拽旋转与滚轮缩放）"
      />

      {!modelsReady && (
        <div className="av-stage3d-loading" style={{ position: "absolute", inset: 0, zIndex: 15 }}>
          <div className="av-crest-ring">
            <ExcaliburSealEmblem className="av-svg-md" style={{ width: 28, height: 28 }} />
          </div>
          <span>正在铸造卡美洛雕塑圣殿…</span>
        </div>
      )}

      {/* Cinematic Vignette Frame */}
      <div className="av-stage3d-vignette" aria-hidden="true" />

      {/* Top Glassmorphic Floating HUD (5-Quest Grail Rail on Wide Screens) */}
      {topOverlay && (
        <div ref={topHudRef} className="av-stage3d-top-hud">
          {topOverlay}
        </div>
      )}

      {/* Zero-Rerender 3D-Projected Crisp Glassmorphic Knight Nameplates */}
      <div className="av-stage3d-seats-layer">
        {view.seats.map((s) => {
          const clickable = isSeatClickable(s);
          const pickedForTeam = canPickTeam && selectedTeam.includes(s.seat);
          const pickedForAssassin = canPickAssassin && assassinTarget === s.seat;
          const sealColor = seatColors[(s.seat - 1) % seatColors.length];
          const showVisionOnSeat = !hideIdentity && view.phase !== "GAME_OVER";
          const isSeenEvil = showVisionOnSeat && visibleEvilSeats.includes(s.seat);
          const isMerlinCand = showVisionOnSeat && merlinCandidateSeats.includes(s.seat);
          const isEvilAlly =
            showVisionOnSeat && knownEvilTeammates.includes(s.seat) && s.seat !== you.seat;

          return (
            <button
              key={s.seat}
              type="button"
              ref={(el) => {
                if (el) {
                  tagNodesRef.current.set(s.seat, el);
                } else {
                  tagNodesRef.current.delete(s.seat);
                }
              }}
              disabled={!clickable}
              onClick={() => onSeatClick(s)}
              className={[
                "av-seat-card",
                "av-seat-3d-tag",
                clickable ? "can-pick" : "",
                hoveredSeat === s.seat ? "is-3d-hovered" : "",
                s.seat === you.seat ? "is-me" : "",
                s.onProposedTeam && !pickedForTeam ? "on-team" : "",
                pickedForTeam ? "is-picked-team" : "",
                pickedForAssassin ? "is-picked-assassin" : "",
                s.isCurrentSpeaker ? "is-speaking" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className="av-seat-top">
                <div className="av-seat-id">
                  <span className="av-seat-seal" style={{ background: sealColor }}>
                    {s.seat}
                  </span>
                  <span className="av-seat-name" title={s.displayName}>
                    {s.displayName}
                  </span>
                </div>

                <div className="av-seat-icons">
                  {s.isLeader && (
                    <span className="av-crown-token" title="本任队长">
                      <CrownLeaderIcon className="av-svg-sm" />
                    </span>
                  )}
                  {(s.onProposedTeam || pickedForTeam) && (
                    <span className="av-shield-token" title="远征车队成员">
                      <ExpeditionShieldIcon className="av-svg-sm" />
                    </span>
                  )}
                  {s.isCurrentSpeaker && (
                    <span className="av-eq-bars" title="正在发言">
                      <span className="av-eq-bar b1" />
                      <span className="av-eq-bar b2" />
                      <span className="av-eq-bar b3" />
                    </span>
                  )}
                </div>
              </div>

              <div className="av-seat-bottom">
                <div className="av-seat-chip-row">
                  {s.seat === you.seat && <span className="av-badge gold">我</span>}
                  {s.isHost && view.phase === "LOBBY" && (
                    <span className="av-badge gold">房主</span>
                  )}
                  {s.isLeader && <span className="av-badge gold">队长</span>}
                  {s.onProposedTeam && !canPickTeam && (
                    <span className="av-badge good">车队</span>
                  )}
                  {view.phase === "PROPOSAL_SPEECH" &&
                    s.hasSpokenThisTurn &&
                    !s.isCurrentSpeaker && <span className="av-badge emerald">✓已言</span>}
                  {view.phase === "TEAM_VOTE" && (
                    <span className={`av-badge ${s.hasVotedTeam ? "emerald" : ""}`}>
                      {s.hasVotedTeam ? "✓落章" : "待投"}
                    </span>
                  )}
                  {s.lastPublicVote !== undefined && view.phase !== "TEAM_VOTE" && (
                    <span className={`av-badge ${s.lastPublicVote ? "good" : "evil"}`}>
                      {s.lastPublicVote ? "⚪赞" : "⚫反"}
                    </span>
                  )}
                </div>

                {pickedForTeam ? (
                  <span className="av-badge aim-team">✓上车</span>
                ) : pickedForAssassin ? (
                  <span className="av-badge aim-danger">🎯刺杀</span>
                ) : s.revealedRole ? (
                  <span
                    className={`av-badge ${
                      s.revealedAlignment === "GOOD" ? "good" : "evil"
                    }`}
                  >
                    {roleTitles[s.revealedRole] || s.revealedRoleName}
                  </span>
                ) : isSeenEvil ? (
                  <span className="av-badge evil">红方暗影</span>
                ) : isMerlinCand ? (
                  <span className="av-badge mystic">梅林候选</span>
                ) : isEvilAlly ? (
                  <span className="av-badge evil">红方同盟</span>
                ) : null}
              </div>
            </button>
          );
        })}

        {/* Empty Seat Ghost Tags in Lobby */}
        {Array.from({ length: emptySeatCount }).map((_, idx) => {
          const slotNum = view.seats.length + idx + 1;
          return (
            <div
              key={`empty-3d-${slotNum}`}
              ref={(el) => {
                if (el) {
                  tagNodesRef.current.set(slotNum, el);
                } else {
                  tagNodesRef.current.delete(slotNum);
                }
              }}
              className="av-seat-card av-seat-3d-tag is-empty-slot"
            >
              <div className="av-seat-top">
                <div className="av-seat-id">
                  <span className="av-seat-seal av-seat-seal-empty">{slotNum}</span>
                  <span className="av-seat-empty-txt">虚位以待</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Glassmorphic Floating HUD (5-Reject Bar + Camera Controls) */}
      <div ref={bottomHudRef} className="av-stage3d-bottom-hud">
        <div className="av-stage3d-controls-row">
          <div className="av-stage3d-hint-pill">
            {canPickTeam ? (
              <span className="av-hint-gold">
                ✦ 点击 3D 骑士棋子或名牌点选远征车队 ({selectedTeam.length}/{activeTeamSize})
              </span>
            ) : canPickAssassin ? (
              <span className="av-hint-danger">
                🗡️ 刺客亮刀 · 点击 3D 蓝方席位锁定梅林目标
              </span>
            ) : (
              <span>
                卡美洛 3D 圣殿 · {view.seats.length}/{totalRingSlots} 骑士 · 拖拽可环视圆桌
              </span>
            )}
          </div>

          <div className="av-cam-pills" role="group" aria-label="3D 镜头视角控制">
            <button
              type="button"
              className={`av-cam-btn ${cameraPreset === "standard" ? "active" : ""}`}
              onClick={() => handlePreset("standard")}
            >
              标准圆桌
            </button>
            <button
              type="button"
              className={`av-cam-btn ${cameraPreset === "tactical" ? "active" : ""}`}
              onClick={() => handlePreset("tactical")}
            >
              俯视战术
            </button>
            <button
              type="button"
              className={`av-cam-btn ${cameraPreset === "dramatic" ? "active" : ""}`}
              onClick={() => handlePreset("dramatic")}
            >
              戏剧低角
            </button>
            <button
              type="button"
              className="av-cam-btn"
              onClick={onSwitchTo2D}
              title="切换至轻量 2D 平面圆桌视图"
            >
              2D
            </button>
          </div>
        </div>

        {bottomOverlay}
      </div>
    </div>
  );
}
