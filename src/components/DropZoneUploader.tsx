import React, { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';

export interface DroppedMediaPayload {
  audioFiles: File[];
  imageFiles: File[];
  bpmOverride?: number;
}

interface DropZoneUploaderProps {
  activeChannelName: string;
  defaultBpm: number;
  persistedTrackCount: number;
  onFilesAccepted: (payload: DroppedMediaPayload) => void;
  onClearPersisted: () => void;
}

const AUDIO_EXT_RE = /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i;
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|svg)$/i;

export const DropZoneUploader: React.FC<DropZoneUploaderProps> = ({
  activeChannelName,
  defaultBpm,
  persistedTrackCount,
  onFilesAccepted,
  onClearPersisted,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [bpmInput, setBpmInput] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const processFileList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    const audioFiles = files.filter(
      (f) => f.type.startsWith('audio/') || AUDIO_EXT_RE.test(f.name)
    );
    const imageFiles = files.filter(
      (f) => f.type.startsWith('image/') || IMAGE_EXT_RE.test(f.name)
    );

    if (audioFiles.length === 0 && imageFiles.length === 0) {
      setFeedback('Keine unterstützte Audio- (.mp3/.wav) oder Bilddatei erkannt.');
      return;
    }

    const parsedBpm = Number.parseInt(bpmInput, 10);
    const bpmOverride =
      Number.isFinite(parsedBpm) && parsedBpm >= 50 && parsedBpm <= 220
        ? parsedBpm
        : undefined;

    onFilesAccepted({ audioFiles, imageFiles, bpmOverride });

    const parts: string[] = [];
    if (audioFiles.length > 0) parts.push(`${audioFiles.length} Audio`);
    if (imageFiles.length > 0) parts.push(`${imageFiles.length} Cover`);
    setFeedback(`${parts.join(' + ')} in ${activeChannelName} gespeichert.`);
  };

  return (
    <section aria-label="Lokaler Track- und Cover-Upload" className="p-4 bg-[#0A0A0A]">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-[#A8A8A0]">
            Upload / Drop-Zone
          </h2>
          {persistedTrackCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onClearPersisted();
                setFeedback('Lokale Uploads zurückgesetzt.');
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#787872] hover:text-[#E13B22] transition-colors cursor-pointer"
              title="Gespeicherte lokale Uploads entfernen"
            >
              <Trash2 className="w-3 h-3" strokeWidth={1.75} />
              <span>Leeren ({persistedTrackCount})</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor="drop-bpm-input" className="text-xs text-[#787872]">
            BPM:
          </label>
          <input
            id="drop-bpm-input"
            type="number"
            min={50}
            max={220}
            placeholder={String(defaultBpm)}
            value={bpmInput}
            onChange={(e) => setBpmInput(e.target.value)}
            className="w-16 px-1.5 py-0.5 text-xs bg-[#111110] border border-[#2C2C2A] text-[#F4F4F0] placeholder:text-[#52524E] focus:outline-none focus:border-[#F4F4F0]"
          />
        </div>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          processFileList(e.dataTransfer.files);
        }}
        className={`border border-dashed px-4 py-4 text-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E13B22] ${
          isDragging
            ? 'border-[#F4F4F0] bg-[#F4F4F0] text-[#0A0A0A]'
            : 'border-[#3A3A36] bg-[#111110] text-[#F4F4F0] hover:border-[#F4F4F0]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,image/*"
          className="hidden"
          onChange={(e) => {
            processFileList(e.target.files);
            e.target.value = '';
          }}
        />
        <Upload
          className={`w-4 h-4 mx-auto mb-2 ${
            isDragging ? 'text-[#0A0A0A]' : 'text-[#A8A8A0]'
          }`}
          strokeWidth={1.75}
        />
        <p className="text-xs font-medium">
          Audio (.mp3/.wav) oder Cover hier ablegen
        </p>
        <p
          className={`text-xs mt-1 ${
            isDragging ? 'text-[#3A3A36]' : 'text-[#787872]'
          }`}
        >
          Bleibt lokal in {activeChannelName} gespeichert
        </p>
      </div>

      {feedback && (
        <p className="mt-2 text-xs text-[#A8A8A0]" role="status">
          {feedback}
        </p>
      )}
    </section>
  );
};
