"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Pause, Play, RotateCcw, Sparkles, Square } from "lucide-react";
import { ShapConfidenceBar } from "@/components/ShapConfidenceBar";
import { initMediaPipeLandmarkers, type MediaPipeBundle } from "@/lib/mediapipe";
import type { LandmarkFrame, LandmarkPoint, SignPredictionMessage } from "@/lib/types";

const WS_BASE_URL = process.env.NEXT_PUBLIC_WS_BASE_URL ?? "";

const WINDOW_SIZE = 45;
const SEND_INTERVAL_FRAMES = 8;

const SAMPLE_PREVIEWS: SignPredictionMessage[] = [
  {
    type: "prediction",
    session_id: "sample-preview",
    predicted_sign: "BONAFIDE",
    confidence: 0.91,
    top_k: [
      { label: "BONAFIDE", confidence: 0.91 },
      { label: "CERTIFICATE", confidence: 0.06 },
      { label: "FORM", confidence: 0.03 },
    ],
    reliability: {
      reliability_status: "reliable",
      unreliable_probability: 0.12,
      repeat_recommended: false,
      explanation: "Clear hand visibility and steady wrist angle support a dependable reading.",
      top_factors: [
        { feature: "Hand landmark visibility", value: 0.97, shap_impact: -0.18 },
        { feature: "Motion stability", value: 0.89, shap_impact: -0.11 },
        { feature: "Model margin (top 1 vs 2)", value: 0.85, shap_impact: -0.09 },
      ],
      auditor_source: "sample-preview",
    },
    stabilized_label: "BONAFIDE",
    token_accepted: true,
    gloss_sequence: ["BONAFIDE"],
    latency_ms: { preprocess: 0.9, inference: 1.82, total: 2.72 },
    stats: {},
    model_loaded: false,
  },
  {
    type: "prediction",
    session_id: "sample-preview",
    predicted_sign: "CERTIFICATE",
    confidence: 0.61,
    top_k: [
      { label: "CERTIFICATE", confidence: 0.61 },
      { label: "DOCUMENT", confidence: 0.24 },
      { label: "ID_CARD", confidence: 0.15 },
    ],
    reliability: {
      reliability_status: "uncertain",
      unreliable_probability: 0.68,
      repeat_recommended: true,
      explanation: "Partial hand overlap lowered certainty. Ask the signer to repeat the gesture slowly.",
      top_factors: [
        { feature: "Finger occlusion ratio", value: 0.42, shap_impact: 0.24 },
        { feature: "Model margin (top 1 vs 2)", value: 0.37, shap_impact: 0.17 },
        { feature: "Lighting contrast score", value: 0.78, shap_impact: -0.06 },
      ],
      auditor_source: "sample-preview",
    },
    stabilized_label: null,
    token_accepted: false,
    gloss_sequence: ["BONAFIDE"],
    latency_ms: { preprocess: 1.1, inference: 1.84, total: 2.94 },
    stats: {},
    model_loaded: false,
  },
];

export function WebcamSignCapture() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mpRef = useRef<MediaPipeBundle | null>(null);
  const rafRef = useRef<number | null>(null);
  const bufferRef = useRef<LandmarkFrame[]>([]);
  const frameCounterRef = useRef<number>(0);
  const pausedRef = useRef<boolean>(false);

  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [status, setStatus] = useState("Camera ready");
  const [delegate, setDelegate] = useState<string>("—");
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<SignPredictionMessage | null>(null);
  const [glossSequence, setGlossSequence] = useState<string[]>([]);
  const [sampleIndex, setSampleIndex] = useState(0);

  const connectWebSocket = useCallback(() => {
    if (!WS_BASE_URL) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
    const ws = new WebSocket(`${WS_BASE_URL}/ws/sign-stream`);
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "prediction") {
          setPrediction(msg as SignPredictionMessage);
          setGlossSequence(msg.gloss_sequence ?? []);
        } else if (msg.type === "gloss_updated" || msg.type === "reset_ack") {
          setGlossSequence(msg.gloss_sequence ?? []);
        }
      } catch {
        // Ignore malformed payloads safely
      }
    };
    wsRef.current = ws;
  }, []);

  const stopCapture = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mpRef.current) {
      mpRef.current.close();
      mpRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    bufferRef.current = [];
    setIsRunning(false);
    setIsPaused(false);
    pausedRef.current = false;
    setWsConnected(false);
    setStatus("Camera ready");
  }, []);

  useEffect(() => {
    return () => {
      stopCapture();
    };
  }, [stopCapture]);

  const drawLandmarks = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: LandmarkFrame
  ) => {
    ctx.clearRect(0, 0, width, height);
    const drawPoints = (pts: LandmarkPoint[] | null, color: string, radius: number) => {
      if (!pts) return;
      ctx.fillStyle = color;
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawPoints(frame.pose, "#38bdf8", 3);
    drawPoints(frame.left_hand, "#34d399", 4);
    drawPoints(frame.right_hand, "#fbbf24", 4);
  };

  const loop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const mp = mpRef.current;

    if (video && canvas && mp && video.readyState >= 2 && !pausedRef.current) {
      const now = performance.now();
      const handRes = mp.handLandmarker.detectForVideo(video, now);
      const poseRes = mp.poseLandmarker.detectForVideo(video, now);

      let leftHand: LandmarkPoint[] | null = null;
      let rightHand: LandmarkPoint[] | null = null;

      if (handRes.landmarks && handRes.handednesses) {
        handRes.landmarks.forEach((lms, i) => {
          const cat = handRes.handednesses[i]?.[0]?.categoryName?.toLowerCase();
          const parsed: LandmarkPoint[] = lms.map((lm) => ({
            x: lm.x,
            y: lm.y,
            z: lm.z,
            visibility: lm.visibility ?? 1.0,
          }));
          if (cat === "left") leftHand = parsed;
          if (cat === "right") rightHand = parsed;
        });
      }

      const pose: LandmarkPoint[] | null = poseRes.landmarks?.[0]
        ? poseRes.landmarks[0].map((lm) => ({
            x: lm.x,
            y: lm.y,
            z: lm.z,
            visibility: lm.visibility ?? 1.0,
          }))
        : null;

      const frame: LandmarkFrame = {
        left_hand: leftHand,
        right_hand: rightHand,
        pose,
        auto_fix_handedness: true,
      };

      const ctx = canvas.getContext("2d");
      if (ctx) {
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        drawLandmarks(ctx, canvas.width, canvas.height, frame);
      }

      bufferRef.current.push(frame);
      if (bufferRef.current.length > WINDOW_SIZE) {
        bufferRef.current.shift();
      }

      frameCounterRef.current += 1;
      if (
        frameCounterRef.current % SEND_INTERVAL_FRAMES === 0 &&
        bufferRef.current.length >= 15 &&
        wsRef.current?.readyState === WebSocket.OPEN
      ) {
        wsRef.current.send(
          JSON.stringify({
            type: "frames",
            session_id: "local-demo",
            seq_len: WINDOW_SIZE,
            top_k: 3,
            frames: bufferRef.current,
          })
        );
      }
    }

    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const startCapture = async () => {
    setError(null);
    setStatus("Starting camera & MediaPipe…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const bundle = await initMediaPipeLandmarkers();
      mpRef.current = bundle;
      setDelegate(bundle.delegate);

      connectWebSocket();
      setIsRunning(true);
      setIsPaused(false);
      pausedRef.current = false;
      setStatus(`Tracking active (${bundle.delegate})`);
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopCapture();
      setError(
        err instanceof Error
          ? err.message
          : "Unable to initialize camera or MediaPipe."
      );
    }
  };

  const togglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    pausedRef.current = next;
    setStatus(next ? "Paused" : `Tracking active (${delegate})`);
  };

  const clearGlosses = () => {
    setGlossSequence([]);
    setPrediction(null);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "reset" }));
    }
  };

  const confirmCurrent = () => {
    if (!prediction || prediction.predicted_sign === "UNKNOWN") return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "confirm_manual", label: prediction.predicted_sign })
      );
    } else {
      setGlossSequence((prev) => [...prev, prediction.predicted_sign]);
    }
  };

  const previewSample = () => {
    const next = SAMPLE_PREVIEWS[sampleIndex % SAMPLE_PREVIEWS.length];
    setSampleIndex((i) => i + 1);
    setPrediction(next);
    if (next.token_accepted) {
      setGlossSequence((prev) =>
        prev.includes(next.predicted_sign) ? prev : [...prev, next.predicted_sign]
      );
    }
    setStatus("Showing sample audit preview");
  };

  return (
    <div className="space-y-5">
      {/* Camera Stage */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 dark:border-slate-700">
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-full w-full object-cover"
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {/* Subtle tracking scan line when live and unpaused */}
        {isRunning && !isPaused && (
          <div
            aria-hidden="true"
            className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-blue-400/20 via-blue-400/5 to-transparent"
          />
        )}

        {/* Framing corner guides */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-4">
          <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white/45" />
          <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white/45" />
          <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white/45" />
          <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white/45" />
        </div>

        {!isRunning && (
          <>
            <img
              src="/images/sign_gesture_studio.jpg"
              alt="Expressive hands positioned clearly for sign language landmark tracking."
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-85"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/25"
            />
            <div className="relative z-10 flex h-full flex-col justify-end p-5 text-white sm:p-6">
              <p className="font-display text-lg font-semibold leading-snug">
                Private, on-device hand tracking
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-200 sm:text-sm">
                Start your camera to map hand and posture landmarks locally, or
                preview a sample reliability reading without a webcam.
              </p>
            </div>
          </>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={startCapture}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-all duration-150 hover:bg-blue-800 active:scale-[0.98] whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Camera className="h-3.5 w-3.5" />
            Start Camera
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={togglePause}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white transition hover:bg-amber-700 whitespace-nowrap shrink-0"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={stopCapture}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-rose-700 px-4 text-xs font-semibold text-white transition hover:bg-rose-800 whitespace-nowrap shrink-0"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          </>
        )}

        <button
          type="button"
          onClick={previewSample}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Sparkles className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
          Preview Sample
        </button>

        <button
          type="button"
          onClick={confirmCurrent}
          disabled={!prediction}
          className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Add Token
        </button>

        <button
          type="button"
          onClick={clearGlosses}
          aria-label="Clear sequence"
          className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      {/* Plain-language legend & status line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span>Pose: sky</span>
          <span aria-hidden="true">·</span>
          <span>Left hand: emerald</span>
          <span aria-hidden="true">·</span>
          <span>Right hand: amber</span>
        </div>
        <span className="tabular-nums">
          {status}
          {WS_BASE_URL ? ` · Stream: ${wsConnected ? "connected" : "offline"}` : ""}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="animate-pop rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Prediction & Reliability Audit */}
      <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
        <ShapConfidenceBar
          predictedSign={prediction?.predicted_sign ?? ""}
          confidence={prediction?.confidence ?? 0}
          reliability={prediction?.reliability ?? null}
        />
      </div>

      {/* Accepted Gloss Sequence */}
      <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Accepted sign sequence
          </h4>
          {prediction && (
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {prediction.latency_ms.total} ms total · {prediction.latency_ms.inference} ms infer
            </span>
          )}
        </div>
        <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2">
          {glossSequence.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Confirmed signs appear here in order so you can pass them to the policy copilot.
            </p>
          ) : (
            glossSequence.map((token, idx) => (
              <span
                key={`${token}-${idx}`}
                className="animate-pop inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 font-mono text-xs font-semibold text-blue-800 dark:bg-blue-950/70 dark:text-blue-200"
              >
                <span className="text-[10px] text-blue-500 tabular-nums dark:text-blue-400">
                  {idx + 1}.
                </span>
                {token}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
