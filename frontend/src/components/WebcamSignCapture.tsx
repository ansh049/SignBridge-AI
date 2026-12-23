"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ShapConfidenceBar } from "@/components/ShapConfidenceBar";
import { initMediaPipeLandmarkers, type MediaPipeBundle } from "@/lib/mediapipe";
import type { LandmarkFrame, LandmarkPoint, SignPredictionMessage } from "@/lib/types";

const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_BASE_URL ?? "ws://localhost:8000";

const WINDOW_SIZE = 45;
const SEND_INTERVAL_FRAMES = 8;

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
  const [status, setStatus] = useState("Camera stopped");
  const [delegate, setDelegate] = useState<string>("—");
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<SignPredictionMessage | null>(null);
  const [glossSequence, setGlossSequence] = useState<string[]>([]);

  const connectWebSocket = useCallback(() => {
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
        // Ignore malformed server payloads safely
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
    setStatus("Camera stopped");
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

      // Maintain compact sliding window of JSON landmarks (never raw video)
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
    setStatus("Initializing webcam & MediaPipe...");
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
      setStatus(`Live (${bundle.delegate} delegate · landmarks only)`);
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
    setStatus(next ? "Paused" : `Live (${delegate} delegate · landmarks only)`);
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

  return (
    <div className="space-y-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-stone-200 bg-stone-950 shadow-inner">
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
        {!isRunning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-900/75 p-4 text-center">
            <p className="text-sm font-semibold text-white">
              Privacy-First Local Landmark Extraction
            </p>
            <p className="mt-1 max-w-sm text-xs text-stone-300">
              MediaPipe runs directly in your browser. Only compact JSON hand &amp;
              pose coordinates are sent to FastAPI — never raw video.
            </p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={startCapture}
            className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            Start Camera
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={togglePause}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              onClick={stopCapture}
              className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Stop
            </button>
          </>
        )}
        <button
          type="button"
          onClick={confirmCurrent}
          disabled={!prediction}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
        >
          Confirm Token
        </button>
        <button
          type="button"
          onClick={clearGlosses}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100"
        >
          Clear Sequence
        </button>

        <span className="ml-auto text-xs text-stone-500">
          {status} · WS: {wsConnected ? "connected" : "offline"}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Prediction & SHAP reliability panel */}
      <ShapConfidenceBar
        predictedSign={prediction?.predicted_sign ?? ""}
        confidence={prediction?.confidence ?? 0}
        reliability={prediction?.reliability ?? null}
      />

      {/* Accepted Gloss Sequence */}
      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Accepted Gloss Sequence
          </h3>
          {prediction && (
            <span className="font-mono text-xs text-stone-500">
              Latency: {prediction.latency_ms.total} ms (infer{" "}
              {prediction.latency_ms.inference} ms)
            </span>
          )}
        </div>
        <div className="mt-2 flex min-h-8 flex-wrap gap-2">
          {glossSequence.length === 0 ? (
            <span className="text-xs text-stone-500">
              Accepted signs will appear here once stabilized or manually confirmed.
            </span>
          ) : (
            glossSequence.map((token, idx) => (
              <span
                key={`${token}-${idx}`}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-semibold text-blue-800"
              >
                {token}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
