import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Info,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ResponseMeta, ServerCapabilities, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { ErrorBanner } from '../ErrorBanner';

type StudioMode = 'create' | 'edit';

const STYLES = [
  'Photorealistic',
  'Editorial Illustration',
  'Minimalist Vector',
  'Architectural 3D',
  'Product Studio',
  'Watercolor',
];

const ASPECT_RATIOS = ['1:1', '16:9', '4:3', '3:4', '9:16'] as const;

interface ReferenceImage {
  fileName: string;
  mimeType: string;
  base64Data: string;
  previewUrl: string;
}

interface ImageStudioViewProps {
  capabilities: ServerCapabilities | null;
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function ImageStudioView({
  capabilities,
  settings,
  onLogActivity,
  onUsageChanged,
}: ImageStudioViewProps) {
  const [mode, setMode] = useState<StudioMode>('create');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('Photorealistic');
  const [aspectRatio, setAspectRatio] = useState<(typeof ASPECT_RATIOS)[number]>('16:9');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [referenceImage, setReferenceImage] = useState<ReferenceImage | null>(null);

  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [refineMeta, setRefineMeta] = useState<ResponseMeta | null>(null);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [generatedCaption, setGeneratedCaption] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageGenEnabled = Boolean(capabilities?.imageGenerationAvailable);

  const handleUploadReference = (file: File) => {
    setError(null);
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.type)) {
      setError({
        message: 'Unsupported image format.',
        hint: 'Please upload a PNG, JPG, or WEBP image up to 8 MB.',
      });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError({
        message: 'Image exceeds the 8 MB limit.',
        hint: 'Choose a smaller PNG, JPG, or WEBP file.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setReferenceImage({
        fileName: file.name,
        mimeType: file.type,
        base64Data,
        previewUrl: dataUrl,
      });
    };
    reader.onerror = () => {
      setError({ message: 'Failed to load reference image.' });
    };
    reader.readAsDataURL(file);
  };

  const handleEnhancePrompt = async () => {
    if (!prompt.trim() || isEnhancing) return;
    setError(null);
    setRefineMeta(null);
    setIsEnhancing(true);

    try {
      const data = await aiService.refineImagePrompt({
        mode,
        prompt,
        style,
        aspectRatio,
        model: settings.selectedModel,
        referenceImage:
          mode === 'edit' && referenceImage
            ? {
                data: referenceImage.base64Data,
                mimeType: referenceImage.mimeType,
              }
            : undefined,
      });
      if (data.enhancedPrompt) {
        setPrompt(data.enhancedPrompt);
        if (data.meta) setRefineMeta(data.meta);
        onLogActivity(
          mode === 'edit' ? 'Refined image edit prompt' : 'Enhanced image prompt',
          data.enhancedPrompt
        );
        onUsageChanged();
      }
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message || 'Unable to refine prompt right now.',
        hint: apiErr?.hint,
        retryAfterSec: apiErr?.retryAfterSec,
      });
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleGenerateImage = async () => {
    if (!imageGenEnabled || !prompt.trim() || isGenerating) return;
    setError(null);
    setIsGenerating(true);

    try {
      const data = await aiService.generateImage({
        prompt,
        style,
        aspectRatio,
        negativePrompt,
      });
      setGeneratedImageUrl(data.imageDataUrl);
      setGeneratedCaption(data.caption || '');
      onLogActivity('Generated image', prompt.trim());
      onUsageChanged();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message || 'Image generation failed.',
        hint: apiErr?.hint,
        retryAfterSec: apiErr?.retryAfterSec,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!prompt.trim()) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-white">AI Image Studio</h1>
        <p className="mt-1 text-sm text-slate-400">
          Create visual concepts or analyze reference photos to craft precise editing instructions.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="mb-6 flex gap-1.5 rounded-xl border border-slate-800/90 bg-[#0B1222] p-1.5 sm:max-w-sm">
        <button
          type="button"
          onClick={() => {
            setMode('create');
            setError(null);
          }}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap shrink-0 ${
            mode === 'create'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
          }`}
        >
          Create Image
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('edit');
            setError(null);
          }}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap shrink-0 ${
            mode === 'edit'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
          }`}
        >
          Edit Image
        </button>
      </div>

      {/* Transparent Capability Banner when image model is not enabled */}
      {!imageGenEnabled && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/25 px-4 py-3.5 text-sm text-amber-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p className="font-medium">
              Direct pixel rendering requires a billing-enabled image model API key
            </p>
            <p className="text-xs leading-relaxed text-amber-200/80">
              {capabilities?.imageUnavailableReason ||
                'Live image creation and editing via Gemini image models require paid API access.'}{' '}
              You can still upload a reference photo and use the free-tier Gemini Prompt Refiner below to craft exact creation or edit prompts.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-6">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={() => void handleEnhancePrompt()}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Studio Controls */}
        <div className="space-y-5 rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 lg:col-span-5">
          {mode === 'edit' && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadReference(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <span className="block text-xs font-medium text-slate-300">
                Reference image to edit
              </span>
              {referenceImage ? (
                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#080D1A] p-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={referenceImage.previewUrl}
                      alt={referenceImage.fileName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-md border border-slate-800 object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-200">
                        {referenceImage.fileName}
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-0.5 text-[11px] font-medium text-violet-300 hover:text-violet-200"
                      >
                        Replace image
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReferenceImage(null)}
                    aria-label="Remove reference image"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-2 flex min-h-[76px] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 bg-[#080D1A] px-4 py-3 text-xs text-slate-300 transition-colors hover:border-violet-500/50 hover:text-white"
                >
                  <Upload className="h-4 w-4 text-violet-400" />
                  <span>Upload PNG, JPG, or WEBP reference image</span>
                </button>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="img-prompt" className="text-sm font-medium text-slate-200">
                {mode === 'edit' ? 'Edit instructions' : 'Visual prompt'}
              </label>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                disabled={!prompt.trim()}
                className="inline-flex min-h-[32px] items-center gap-1 text-xs font-medium text-slate-400 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy prompt</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="img-prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'edit'
                  ? 'Describe what to change (e.g., replace the sky with golden hour clouds while keeping the foreground lighting warm)...'
                  : 'Describe your scene, subject, lighting, materials, and mood...'
              }
              className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            {refineMeta?.model && (
              <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                Refined with {refineMeta.model}
                {typeof refineMeta.latencyMs === 'number'
                  ? ` · ${(refineMeta.latencyMs / 1000).toFixed(1)}s`
                  : ''}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="img-style" className="block text-xs font-medium text-slate-400">
              Visual style
            </label>
            <select
              id="img-style"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              {STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-400">Aspect ratio</span>
            <div className="mt-1.5 grid grid-cols-5 gap-1.5">
              {ASPECT_RATIOS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={`min-h-[44px] rounded-lg border font-mono text-xs transition-colors ${
                    aspectRatio === ratio
                      ? 'border-violet-500 bg-violet-600/20 text-white'
                      : 'border-slate-800 bg-[#080D1A] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="img-negative" className="block text-xs font-medium text-slate-400">
              Elements to avoid (optional)
            </label>
            <input
              id="img-negative"
              type="text"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="e.g., text overlays, blur, harsh lens flare"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleEnhancePrompt()}
              disabled={!prompt.trim() || isEnhancing}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              {isEnhancing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                  <span>Refining...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-violet-300" />
                  <span>{mode === 'edit' ? 'Refine Edit Prompt' : 'Refine Prompt'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleGenerateImage()}
              disabled={!imageGenEnabled || !prompt.trim() || isGenerating}
              title={
                imageGenEnabled
                  ? 'Generate image'
                  : 'Requires a supported Gemini image model and billing-enabled API access'
              }
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Rendering...</span>
                </>
              ) : (
                <span>
                  {imageGenEnabled
                    ? mode === 'edit'
                      ? 'Apply Edit'
                      : 'Generate Image'
                    : 'Rendering Locked'}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Preview Stage */}
        <div className="flex min-h-[460px] flex-col rounded-xl border border-slate-800/90 bg-[#0D1426] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-3.5 text-xs text-slate-400">
            <span>
              {mode === 'edit' ? 'Edit Canvas' : 'Preview Canvas'} · {style} · {aspectRatio}
            </span>
            {generatedImageUrl && (
              <a
                href={generatedImageUrl}
                download="prompt1-studio-image.png"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            )}
          </div>

          <div className="flex flex-1 flex-col items-center justify-center p-6">
            {isGenerating ? (
              <div className="flex flex-col items-center gap-3 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
                <p className="text-sm">Generating your image with {capabilities?.imageModel}...</p>
              </div>
            ) : generatedImageUrl ? (
              <div className="w-full space-y-3">
                <img
                  src={generatedImageUrl}
                  alt={prompt}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[420px] rounded-lg border border-slate-800 object-contain"
                />
                {generatedCaption && (
                  <p className="text-center text-xs text-slate-400">{generatedCaption}</p>
                )}
              </div>
            ) : mode === 'edit' && referenceImage ? (
              <div className="w-full space-y-3 text-center">
                <img
                  src={referenceImage.previewUrl}
                  alt={referenceImage.fileName}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[340px] rounded-lg border border-slate-800 object-contain"
                />
                <p className="text-xs text-slate-400">
                  Reference loaded · Click <span className="text-slate-200">Refine Edit Prompt</span> to analyze this photo and generate an exact edit instruction.
                </p>
              </div>
            ) : (
              <div className="max-w-md text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-[#080D1A] text-slate-400">
                  <ImageIcon className="h-5 w-5" />
                </div>
                <p className="mt-4 text-sm font-medium text-slate-200">
                  {imageGenEnabled
                    ? 'Ready to render'
                    : mode === 'edit'
                      ? 'Upload a photo to refine edit instructions'
                      : 'Studio ready for prompt design'}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  {imageGenEnabled
                    ? 'Enter a description and render directly using your configured Gemini image model.'
                    : 'Prompt1.0 never substitutes placeholder or fake images. Use Refine Prompt to craft art-directed creation or photo-editing instructions on the free tier.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
