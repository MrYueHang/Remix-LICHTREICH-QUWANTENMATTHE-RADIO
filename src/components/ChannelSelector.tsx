import React from 'react';
import type { RadioChannel } from '../types/radio';

interface ChannelSelectorProps {
  channels: RadioChannel[];
  activeChannelId: string;
  isPlaying: boolean;
  onSelectChannel: (channelId: string) => void;
}

export const ChannelSelector: React.FC<ChannelSelectorProps> = ({
  channels,
  activeChannelId,
  isPlaying,
  onSelectChannel,
}) => {
  return (
    <section aria-label="Kanal-Wahlschalter" className="border-b border-[#242422]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#242422] bg-[#111110]">
        <h2 className="text-xs font-semibold tracking-wider text-[#A8A8A0]">
          Kanal-Wahlschalter
        </h2>
        <span className="text-xs text-[#787872]">{channels.length} Frequenzen</span>
      </div>

      <div className="divide-y divide-[#242422]">
        {channels.map((channel, index) => {
          const isActive = channel.id === activeChannelId;
          const leadBpm = channel.tracks[0]?.bpm ?? 128;
          return (
            <button
              key={channel.id}
              type="button"
              onClick={() => onSelectChannel(channel.id)}
              aria-pressed={isActive}
              className={`w-full text-left px-4 py-3 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E13B22] flex items-center justify-between gap-3 ${
                isActive
                  ? 'bg-[#F4F4F0] text-[#0A0A0A]'
                  : 'bg-[#0A0A0A] text-[#F4F4F0] hover:bg-[#161614]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2.5">
                  <span
                    className={`text-xs font-medium ${
                      isActive ? 'text-[#52524E]' : 'text-[#787872]'
                    }`}
                  >
                    0{index + 1}
                  </span>
                  <span className="text-sm font-semibold tracking-tight whitespace-nowrap shrink-0">
                    {channel.band} {channel.frequency}
                  </span>
                  <span className="text-xs font-medium truncate">
                    {channel.name}
                  </span>
                </div>
                <div
                  className={`mt-1 flex items-center gap-2 text-xs ${
                    isActive ? 'text-[#52524E]' : 'text-[#787872]'
                  }`}
                >
                  <span>{channel.tracks.length} Tracks</span>
                  <span aria-hidden="true">·</span>
                  <span>{leadBpm} BPM</span>
                </div>
              </div>

              <div className="shrink-0 text-right">
                {isActive ? (
                  <span
                    className={`text-xs font-semibold tracking-wide whitespace-nowrap ${
                      isPlaying ? 'text-[#E13B22]' : 'text-[#0A0A0A]'
                    }`}
                  >
                    {isPlaying ? `● ${channel.statusTag}` : 'BEREIT'}
                  </span>
                ) : (
                  <span className="text-xs text-[#787872] whitespace-nowrap">
                    Wählen
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
