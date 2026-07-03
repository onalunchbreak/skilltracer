# Research Report: Video & Keyframe Multimodal Analysis for SkillTracer

This report evaluates multimodal analysis models (VLMs) and LLMs for **SkillTracer's per-segment description and validation steps**. It focuses on cost-effective, high-speed, privacy-preserving cloud APIs, adhering to SkillTracer's local-first architecture.

---

## 1. Core Architectural Recommendation: The Local Keyframe Paradigm

For a local-first, privacy-respecting tool like **SkillTracer**, uploading raw video files (MP4, WebM) to cloud APIs is an anti-pattern. Instead, the application should capture ground-truth DOM events locally (mouse clicks, keystrokes) and extract **static screenshots (keyframes) at the exact timestamps of those events**.

### Why Raw Video Upload Fails for SkillTracer:
* **Visual Blindspots:** Standard API video processors (like Gemini) downsample videos to **1 frame per second (FPS)**. Any fast user interaction (e.g., tooltips flashing, hover menus, quick input changes) happening between these 1-second ticks is completely missed.
* **Network & Latency Bottlenecks:** A 1-minute screen recording at 1080p is typically 10–50MB. Uploading this file to a cloud API introduces significant network delay. Processing 60+ frames on the server side adds another 5–15 seconds of VLM latency.
* **Privacy & Compliance Violations:** A raw screen recording contains passive visual exposure—personal tabs, system notifications, or background emails. Redacting raw video files programmatically is extremely difficult.
* **Prohibitive Costs:** Native video processing consumes massive token budgets due to the high volume of frames analyzed (even at 1 FPS).

### Why the Local Keyframe Approach Wins:
* **Frame-Accurate Precision:** By listening to DOM events, SkillTracer extracts frames exactly at the timestamps of user action (e.g., $T_{\text{click}} - 200\text{ms}$ and $T_{\text{click}} + 200\text{ms}$). This captures the precise state transition.
* **Near-Instant Performance:** Sending 2–10 compressed screenshots (totaling <1MB) is extremely fast. Processing 1–3 frames per step takes under 2 seconds of model latency.
* **Privacy & User Control:** Because keyframes are extracted locally, they can be previewed, cropped, or blurred (redacting text/passwords) by the user in the Review UI *before* any data is sent to the cloud.

---

## 2. Tokenization, Pricing, and Cost Comparison

### A. Tokenization Formulas for Images

#### 1. Gemini (3.5 Flash & 3.1 Flash-Lite)
* **Default Resolution:** Processes images at a standard size, costing a flat **258 tokens** per image.
* **Low Resolution (`MEDIA_RESOLUTION_LOW`):** Scales images down, costing a flat **66 tokens** per image.

#### 2. GPT-4o & GPT-4o-mini
* **Low Detail:** Costs a flat **85 tokens** per image.
* **High Detail:** 
  1. The image is scaled to fit within a $2048 \times 2048$ square.
  2. The shortest side is scaled to $768\text{px}$.
  3. The image is split into a grid of $512 \times 512$ tiles (each tile costs 170 tokens).
  4. A flat **85 tokens** are added.
  $$\text{Total Tokens} = 85 + (170 \times \text{Number of } 512\times512 \text{ Tiles})$$
  *Example (1024x768 screenshot):* Resized shortest side to 768px gives $1024 \times 768$, requiring 4 tiles ($2 \times 2$). Cost = $85 + 170 \times 4 = \mathbf{765\text{ tokens}}$.

#### 3. Claude 3.5 Sonnet
* Anthropic calculates tokens using a direct pixel-area scaling formula:
  $$\text{Tokens} \approx \frac{\text{Width} \times \text{Height}}{750}$$
  *Example (Pre-scaled to 1024x576):* $\frac{589,824}{750} = \mathbf{786\text{ tokens}}$.
  *Example (Pre-scaled to 640x360):* $\frac{230,400}{750} = \mathbf{307\text{ tokens}}$.

---

### B. Scenario Cost Comparison: 1-Minute vs. 10-Minute User Session
Assuming 5 user events per minute, extracting 2 keyframes per event (before/after) = **10 images/minute**.

| Approach / Model | Tokens per Minute | Cost per 1-Min Session | Cost per 10-Min Session | Native Video Support |
| :--- | :--- | :--- | :--- | :--- |
| **Raw Video: Gemini 3.5 Flash** (Default Res) | 17,400 tokens (15.4k video + 1.9k audio) | **$0.02610** | **$0.26100** | Yes (File API, 2GB limit) |
| **Raw Video: Gemini 3.1 Flash-Lite** (Default Res) | 17,400 tokens (15.4k video + 1.9k audio) | **$0.00435** | **$0.04350** | Yes (File API, 2GB limit) |
| **Keyframes: Claude 3.5 Sonnet** (1024x576) | 7,860 tokens (10 images × 786 tokens) | **$0.02358** | **$0.23580** | No (Images only) |
| **Keyframes: Claude 3.5 Sonnet** (640x360) | 3,070 tokens (10 images × 307 tokens) | **$0.00921** | **$0.09210** | No (Images only) |
| **Keyframes: GPT-4o** (High Detail, 4 tiles) | 7,650 tokens (10 images × 765 tokens) | **$0.01913** | **$0.19130** | No (Images only) |
| **Keyframes: GPT-4o-mini** (High Detail, 4 tiles) | 7,650 tokens (10 images × 765 tokens) | **$0.00115** | **$0.01150** | No (Images only) |
| **Keyframes: GPT-4o-mini** (Low Detail) | 850 tokens (10 images × 85 tokens) | **$0.00013** | **$0.00130** | No (Images only) |
| **Keyframes: Gemini 3.5 Flash** (Default Res) | 2,580 tokens (10 images × 258 tokens) | **$0.00387** | **$0.03870** | Yes |
| **Keyframes: Gemini 3.1 Flash-Lite** (Default Res) | 2,580 tokens (10 images × 258 tokens) | **$0.00065** | **$0.00650** | Yes |
| **Keyframes: Gemini 3.1 Flash-Lite** (Low Res) | 660 tokens (10 images × 66 tokens) | **$0.00017** | **$0.00165** | Yes |

*Key Takeaway:* Extracting keyframes and processing them with **GPT-4o-mini** or **Gemini 3.1 Flash-Lite** is **3.7x to 26x cheaper** than running raw video through Gemini, and **20x to 180x cheaper** than using Claude 3.5 Sonnet, while achieving significantly higher event-level detail.

---

## 3. Local Keyframe Extraction Implementation

To support the local keyframe approach, developers can implement the following client-side and backend solutions:

### A. Web Extension (Browser Canvas API)
If running inside a Chrome Extension or a web-based client, you can load the recorded video blob into a hidden element, seek to the event timestamps, and draw the frame to a canvas.

```javascript
/**
 * Extracts a compressed, resized screenshot from a video Blob at a specific timestamp.
 * @param {Blob} videoBlob - The local WebM/MP4 video blob.
 * @param {number} timestampSeconds - The event timestamp.
 * @param {number} targetWidth - Width to scale the frame down to.
 * @returns {Promise<string>} Base64 Data URL (JPEG).
 */
export function extractFrame(videoBlob, timestampSeconds, targetWidth = 1024) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.src = URL.createObjectURL(videoBlob);
    video.muted = true;
    video.playsInline = true;

    video.addEventListener("loadedmetadata", () => {
      const aspectRatio = video.videoHeight / video.videoWidth;
      const targetHeight = Math.round(targetWidth * aspectRatio);

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");

      const onSeeked = () => {
        ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
        URL.revokeObjectURL(video.src);
        video.removeEventListener("seeked", onSeeked);
        resolve(dataUrl);
      };

      video.addEventListener("seeked", onSeeked);
      video.currentTime = timestampSeconds;
    });

    video.addEventListener("error", (e) => reject(e));
  });
}
```

### B. Desktop App (Tauri / Local Node.js via FFmpeg)
For a desktop recording agent, we run a localized FFmpeg query:
```bash
# Example: Extracting 1 frame at exactly 12.4 seconds
ffmpeg -ss 7.4 -i recording.mp4 -ss 5.0 -frames:v 1 -q:v 2 -vf "scale=1024:-1" output_12_4.jpg
```

---

## 4. Latency Minimization Strategies

If the final skill generation latency must be **minimal or almost nil**, the system should adopt the following optimizations:

### 1. DOM-Only Fallback (Zero VLM Latency)
For standard events (e.g., clicking links with clear text labels, typing standard form inputs), SkillTracer can automatically generate descriptions locally from DOM node attributes and accessible roles without querying a VLM at all.
* *Example event:* `{ type: "click", selector: "button#submit", value: "Submit Expense Details" }`
* *Generated description:* `"Click the 'Submit Expense Details' button to submit the form."` (Generated locally in <1ms).

### 2. Parallel Background Processing
Do not wait for the user to hit "Stop Recording" to start VLM processing. Extract keyframes and make VLM calls asynchronously in the background *as events are captured*. When the user clicks "Stop", 90% of the VLM summaries are already completed, reducing final waiting time to near zero.

### 3. Image Cropping / Region-of-Interest (ROI)
Instead of sending a full 1080p screenshot, crop the image around the event's $(X, Y)$ coordinate (e.g., a $300 \times 200$ bounding box centered on the clicked element). 
* **Payload reduction:** JPEG payload drops from 150KB to under 10KB.
* **VLM processing speed:** Model reads the crop faster, resulting in faster time-to-first-token.

---

## 5. Ideal Low-Cost Cloud API Developer Stack Blueprint

Here is how you can set up a low-cost, low-latency testing pipeline for SkillTracer using cloud APIs:

1. **Local Pre-Filtering:** DOM-only descriptors are generated instantly. VLMs are only queued for complex state switches or verification assertions.
2. **Visual Action Step (VLM):**
   * Use **Gemini 3.5 Flash** or **Gemini 3.1 Flash-Lite** via the Google AI Studio Free Tier (1,000+ requests/day free).
   * Configure `response_schema` to return type-safe JSON descriptions.
   * *Antigravity Launch Command:* `agy --model "gemini-3.5-flash"`
3. **Summarization & Validation Step (Text LLM):**
   * Use **DeepSeek-R1 Distill Llama 70B** on **Groq** (Free API Tier) or **DeepSeek-V3** ($0.14/1M cached input) for lightning-fast reasoning and failure analysis.
