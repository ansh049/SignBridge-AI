"use client";

import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";

const MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";

const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export interface MediaPipeBundle {
  handLandmarker: HandLandmarker;
  poseLandmarker: PoseLandmarker;
  delegate: "GPU" | "CPU";
  close: () => void;
}

/**
 * Initialize MediaPipe HandLandmarker (numHands=2, VIDEO mode) and
 * PoseLandmarker (VIDEO mode) in the browser with GPU delegate and
 * automatic graceful CPU fallback.
 */
export async function initMediaPipeLandmarkers(): Promise<MediaPipeBundle> {
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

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
