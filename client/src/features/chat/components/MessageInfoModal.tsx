/*
 * Copyright (c) 2026 Blurz
 */

import { useQuery } from '@tanstack/react-query';
import { CheckCheck, Loader2 } from 'lucide-react';
import type { Message } from '../../../types/message.types';
import { messageService } from '../../../services/message.service';
import { Modal } from '../../../components/ui/Modal';
import { Avatar } from '../../../components/ui/Avatar';
import { formatChatListTime } from '../../../utils/date';

export function MessageInfoModal({
  message,
  onClose,
}: {
  message: Message | null;
  onClose: () => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['message-info', message?.id],
    queryFn: () => messageService.getMessageInfo(message!.id),
    enabled: Boolean(message?.id),
  });

  return (
    <Modal
      open={Boolean(message)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Message Info"
    >
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-[var(--accent)]" />
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--tick-read)] flex items-center gap-1.5 mb-2.5">
              <CheckCheck size={14} /> Read by ({data?.read_by.length || 0})
            </h4>
            {data?.read_by.length ? (
              <div className="space-y-2">
                {data.read_by.map((u) => {
                  const name = `${u.first_name} ${u.last_name}`.trim();
                  return (
                    <div key={u.user_id} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={u.profile_url} name={name} size="xs" />
                        <span className="text-sm text-[var(--text-primary)]">{name}</span>
                      </div>
                      <span className="text-xs text-[var(--text-muted)]">
                        {formatChatListTime(u.read_at)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">Not read yet</p>
            )}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5 mb-2.5">
              <CheckCheck size={14} /> Delivered to ({data?.delivered_to.length || 0})
            </h4>
            {data?.delivered_to.length ? (
              <div className="space-y-2">
                {data.delivered_to.map((u) => {
                  const name = `${u.first_name} ${u.last_name}`.trim();
                  return (
                    <div key={u.user_id} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={u.profile_url} name={name} size="xs" />
                        <span className="text-sm text-[var(--text-primary)]">{name}</span>
                      </div>
                      <span className="text-xs text-[var(--text-muted)]">
                        {formatChatListTime(u.delivered_at)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">No pending deliveries</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
