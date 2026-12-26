import React, { useEffect, useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AccessibleModal } from '@/components/ui/AccessibleModal';
import { ApiError } from '../../../api/client';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import type { LessonTopic } from '../types';
import { createLessonTopicApi, updateTopicApi } from '../catalog.api';

interface TopicModalProps {
  isOpen: boolean;
  onClose: () => void;
  lessonId: string;
  lessonName: string;
  topic: LessonTopic | null; // null => create mode
  defaultOrderNo?: number;
  onSuccess: (saved: LessonTopic) => void;
}

function slugifyTopicCode(rawName: string): string {
  return rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
}

export function TopicModal({
  isOpen,
  onClose,
  lessonId,
  lessonName,
  topic,
  defaultOrderNo = 1,
  onSuccess,
}: TopicModalProps) {
  const isEdit = Boolean(topic);
  const nameId = useId();
  const codeId = useId();
  const orderId = useId();
  const descId = useId();

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [orderNo, setOrderNo] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<{
    code?: string;
    traceId?: string;
    serverMessage?: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (topic) {
        setName(topic.name || '');
        setCode(topic.code || topic.topic_tag || '');
        setCodeTouched(true);
        setDescription(topic.description || '');
        setOrderNo(topic.order_no ?? 1);
      } else {
        setName('');
        setCode('');
        setCodeTouched(false);
        setDescription('');
        setOrderNo(defaultOrderNo);
      }
      setErrorMessage(null);
      setErrorDetails(null);
    }
  }, [isOpen, topic, defaultOrderNo]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!isEdit && !codeTouched) {
      setCode(slugifyTopicCode(value));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const trimmedDesc = description.trim();

    if (!trimmedName) {
      setErrorMessage('Vui lòng nhập tên chủ đề.');
      return;
    }
    if (trimmedName.length > 150) {
      setErrorMessage('Tên chủ đề không được vượt quá 150 ký tự.');
      return;
    }
    if (!trimmedCode) {
      setErrorMessage('Vui lòng nhập mã chủ đề.');
      return;
    }
    if (trimmedCode.length > 100) {
      setErrorMessage('Mã chủ đề không được vượt quá 100 ký tự.');
      return;
    }
    if (!Number.isInteger(Number(orderNo)) || Number(orderNo) < 0) {
      setErrorMessage('Thứ tự hiển thị phải là số nguyên không âm.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setErrorDetails(null);

    try {
      if (isEdit && topic) {
        const res = await updateTopicApi(topic.id, {
          name: trimmedName,
          code: trimmedCode,
          description: trimmedDesc || null,
          order_no: Number(orderNo),
        });
        onSuccess(res.data);
      } else {
        const res = await createLessonTopicApi(lessonId, {
          name: trimmedName,
          code: trimmedCode,
          description: trimmedDesc || null,
          order_no: Number(orderNo),
        });
        onSuccess(res.data);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CONFLICT') {
          setErrorMessage('Mã chủ đề này đã tồn tại trong bài học.');
        } else if (err.code === 'FORBIDDEN') {
          setErrorMessage('Bạn không có quyền quản lý chủ đề của bài học này.');
        } else {
          setErrorMessage(err.message || 'Không thể lưu chủ đề. Vui lòng thử lại.');
        }
        setErrorDetails({
          code: err.code,
          traceId: err.traceId,
          serverMessage: err.serverMessage,
        });
      } else {
        setErrorMessage('Đã xảy ra lỗi không xác định.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Chỉnh sửa chủ đề' : 'Thêm chủ đề mới'}
      description={`Bài học: ${lessonName}`}
      isBusy={isSubmitting}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-semantic-error/30 bg-semantic-error-bg p-3 text-xs text-semantic-error"
          >
            <p className="font-semibold">{errorMessage}</p>
            {errorDetails ? (
              <div className="mt-2">
                <TechnicalDetails
                  code={errorDetails.code}
                  traceId={errorDetails.traceId}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <div>
          <label
            htmlFor={nameId}
            className="mb-1 block text-xs font-semibold text-text-primary"
          >
            Tên chủ đề <span className="text-semantic-error">*</span>
          </label>
          <Input
            id={nameId}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            disabled={isSubmitting}
            placeholder="Ví dụ: Giao thức TCP/IP, Giới hạn hàm số..."
            maxLength={150}
            className="min-h-10 bg-surface-card text-sm text-text-primary placeholder:text-text-secondary"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label
              htmlFor={codeId}
              className="mb-1 block text-xs font-semibold text-text-primary"
            >
              Mã chủ đề <span className="text-semantic-error">*</span>
            </label>
            <Input
              id={codeId}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeTouched(true);
              }}
              disabled={isSubmitting}
              placeholder="vi_du_chu_de..."
              maxLength={100}
              className="min-h-10 bg-surface-card font-mono text-xs text-text-primary placeholder:text-text-secondary"
              required
            />
          </div>

          <div>
            <label
              htmlFor={orderId}
              className="mb-1 block text-xs font-semibold text-text-primary"
            >
              Thứ tự
            </label>
            <Input
              id={orderId}
              type="number"
              min={0}
              value={orderNo}
              onChange={(e) => setOrderNo(Number(e.target.value))}
              disabled={isSubmitting}
              className="min-h-10 bg-surface-card text-sm text-text-primary"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={descId}
            className="mb-1 block text-xs font-semibold text-text-primary"
          >
            Mô tả <span className="font-normal text-text-secondary">(tùy chọn)</span>
          </label>
          <Textarea
            id={descId}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            placeholder="Ghi chú phạm vi kiến thức của chủ đề..."
            rows={2}
            maxLength={1000}
            className="bg-surface-card text-sm text-text-primary placeholder:text-text-secondary"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-surface-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-h-10 text-xs"
          >
            Hủy
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isSubmitting}
            className="min-h-10 gap-2 text-sm font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 aria-hidden="true" className="size-5 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <span>{isEdit ? 'Lưu thay đổi' : 'Thêm chủ đề'}</span>
            )}
          </Button>
        </div>
      </form>
    </AccessibleModal>
  );
}
