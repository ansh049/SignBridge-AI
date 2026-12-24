"use client";

import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";

// Keep CDN fallback strictly aligned with installed @mediapipe/tasks-vision version (1.5.0).
const MEDIAPIPE_WASM_VERSION = "1.5.0";
const LOCAL_WASM_URL = process.env.NEXT_PUBLIC_MEDIAPIPE_WASM_URL || "/mediapipe/wasm";
const CDN_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`;

const HAND_MODEL_URL =
  process.env.NEXT_PUBLIC_MEDIAPIPE_HAND_MODEL_URL ||
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const POSE_MODEL_URL =
  process.env.NEXT_PUBLIC_MEDIAPIPE_POSE_MODEL_URL ||
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export interface MediaPipeBundle {
  handLandmarker: HandLandmarker;
  poseLandmarker: PoseLandmarker;
  delegate: "GPU" | "CPU";
  wasmSource: "local" | "cdn";
  close: () => void;
}

async function resolveVisionTasks(): Promise<{
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
  wasmSource: "local" | "cdn";
}> {
  try {
    // Prefer self-hosted WASM when available (supports offline/kiosk deployments).
    const probe = await fetch(`${LOCAL_WASM_URL}/vision_wasm_internal.js`, { method: "HEAD" });
    if (probe.ok) {
      return {
        vision: await FilesetResolver.forVisionTasks(LOCAL_WASM_URL),
        wasmSource: "local",
      };
    }
  } catch {
    // Fall back to version-matched CDN assets.
  }
  return {
    vision: await FilesetResolver.forVisionTasks(CDN_WASM_URL),
    wasmSource: "cdn",
  };
}

/**
 * Initialize MediaPipe HandLandmarker (numHands=2, VIDEO mode) and
 * PoseLandmarker (VIDEO mode) in the browser with local-first WASM resolution,
 * GPU delegate, and automatic graceful CPU fallback.
 */
export async function initMediaPipeLandmarkers(): Promise<MediaPipeBundle> {
  const { vision, wasmSource } = await resolveVisionTasks();

  const tryCreate = async (delegate: "GPU" | "CPU"): Promise<MediaPipeBundle> => {
    const handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: HAND_MODEL_URL,
        delegate,
      },
      runningMode: "VIDEO",
      numHands: 2,
    });

    const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_URL,
        delegate,
      },
      runningMode: "VIDEO",
      numPoses: 1,
    });

    return {
      handLandmarker,
      poseLandmarker,
      delegate,
      wasmSource,
      close: () => {
        handLandmarker.close();
        poseLandmarker.close();
      },
    };
  };

  try {
    return await tryCreate("GPU");
  } catch {
    return await tryCreate("CPU");
  }
}
