import { PageHeader } from '@/components/ui/PageHeader';
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Pencil,
  Plus,
  RefreshCw,
  Shapes,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { TruncatedText } from '@/components/ui/Tooltip';
import { PaginationFooter } from '@/components/ui/PaginationFooter';
import { cn } from '@/lib/utils';
import { ApiError } from '../../../api/client';
import { CopyButton } from '../../../components/ui/CopyButton';
import { TechnicalDetails } from '../../../components/ui/TechnicalDetails';
import { AccessibleModal } from '@/components/ui/AccessibleModal';
import {
  createQuestionTypeApi,
  deleteQuestionTypeApi,
  getQuestionTypesAdminApi,
  updateQuestionTypeApi,
} from '../question-types.api';
import {
  CORE_QUESTION_TYPE_CODES,
  type QuestionTypeAdminRecord,
} from '../types';

const CORE_CODE_SET = new Set<string>(CORE_QUESTION_TYPE_CODES);

export function QuestionTypesPage() {
  const searchInputId = useId();
  const codeInputId = useId();
  const codeErrorId = useId();
  const nameInputId = useId();
  const nameErrorId = useId();
  const descInputId = useId();

  const [items, setItems] = useState<QuestionTypeAdminRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{
    message: string;
    code?: string;
    traceId?: string;
  } | null>(null);

  // Form Modal (Create / Edit)
  const [formState, setFormState] = useState<{
    mode: 'create' | 'edit';
    record: QuestionTypeAdminRecord | null;
  } | null>(null);
  const [draftCode, setDraftCode] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    code?: string;
    name?: string;
  }>({});
  const [formError, setFormError] = useState<{
    message: string;
    code?: string;
    traceId?: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] =
    useState<QuestionTypeAdminRecord | null>(null);
  const [deleteError, setDeleteError] = useState<{
    message: string;
    code?: string;
    traceId?: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadTypes = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await getQuestionTypesAdminApi(signal);
      setItems(res.data ?? []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof ApiError) {
        setLoadError({
          message: err.message,
          code: err.code,
          traceId: err.traceId,
        });
      } else {
        setLoadError({
          message: 'Không thể tải danh mục dạng câu hỏi.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTypes(controller.signal);
    return () => controller.abort();
  }, [loadTypes, reloadTick]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        (it.description || '').toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  const openCreateModal = () => {
    setDraftCode('');
    setDraftName('');
    setDraftDescription('');
    setFieldErrors({});
    setFormError(null);
    setFormState({ mode: 'create', record: null });
  };

  const openEditModal = (record: QuestionTypeAdminRecord) => {
    setDraftCode(record.code);
    setDraftName(record.name);
    setDraftDescription(record.description ?? '');
    setFieldErrors({});
    setFormError(null);
    setFormState({ mode: 'edit', record });
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!formState || isSaving) return;

    const normalizedCode = draftCode.trim().toUpperCase();
    const normalizedName = draftName.trim();
    const normalizedDesc = draftDescription.trim() ? draftDescription.trim() : null;

    const nextFieldErrors: { code?: string; name?: string } = {};
    if (!normalizedCode) {
      nextFieldErrors.code = 'Mã dạng câu hỏi không được để trống.';
    } else if (normalizedCode.length > 30) {
      nextFieldErrors.code = 'Mã dạng câu hỏi tối đa 30 ký tự.';
    }

    if (!normalizedName) {
      nextFieldErrors.name = 'Tên hiển thị dạng câu hỏi không được để trống.';
    } else if (normalizedName.length > 100) {
      nextFieldErrors.name = 'Tên hiển thị tối đa 100 ký tự.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError(null);
      return;
    }

    setIsSaving(true);
    setFieldErrors({});
    setFormError(null);

    try {
      if (formState.mode === 'create') {
        const res = await createQuestionTypeApi({
          code: normalizedCode,
          name: normalizedName,
          description: normalizedDesc,
        });
        setItems((prev) =>
          [...prev, res.data].sort((a, b) => a.code.localeCompare(b.code))
        );
        setBannerMessage(`Đã tạo dạng câu hỏi mới "${res.data.name}" (${res.data.code}).`);
      } else if (formState.record) {
        const res = await updateQuestionTypeApi(formState.record.id, {
          code: normalizedCode,
          name: normalizedName,
          description: normalizedDesc,
        });
        setItems((prev) =>
          prev
            .map((item) => (item.id === res.data.id ? res.data : item))
            .sort((a, b) => a.code.localeCompare(b.code))
        );
        setBannerMessage(`Đã cập nhật dạng câu hỏi "${res.data.name}".`);
      }
      setFormState(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CONFLICT') {
          setFieldErrors({ code: 'Mã dạng câu hỏi này đã tồn tại.' });
          setFormError({
            message: `Mã dạng câu hỏi '${normalizedCode}' đã tồn tại trong hệ thống.`,
            code: err.code,
            traceId: err.traceId,
          });
        } else {
          setFormError({
            message: err.message,
            code: err.code,
            traceId: err.traceId,
          });
        }
      } else {
        setFormError({
          message: 'Không thể lưu dạng câu hỏi. Vui lòng thử lại.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await deleteQuestionTypeApi(deleteTarget.id);
      setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setBannerMessage(`Đã xóa dạng câu hỏi "${deleteTarget.name}" (${deleteTarget.code}).`);
      setDeleteTarget(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'CONFLICT') {
          setDeleteError({
            message:
              'Không thể xóa dạng câu hỏi này vì đang có câu hỏi hoặc ma trận đề thi sử dụng.',
            code: err.code,
            traceId: err.traceId,
          });
        } else {
          setDeleteError({
            message: err.message,
            code: err.code,
            traceId: err.traceId,
          });
        }
      } else {
        setDeleteError({
          message: 'Không thể xóa dạng câu hỏi. Vui lòng thử lại.',
        });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const isEditingCoreCode =
    formState?.mode === 'edit' &&
    formState.record !== null &&
    CORE_CODE_SET.has(formState.record.code);

  return (
    <div className="space-y-6">
      <PageHeader title="Danh mục dạng câu hỏi">
        <Button
          type="button"
          variant="outline"
          size="action"
          onClick={() => setReloadTick((t) => t + 1)}
          disabled={isLoading}
        >
          <RefreshCw
            aria-hidden="true"
            className={`size-5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>Làm mới</span>
        </Button>

        <Button
          type="button"
          size="action"
          onClick={openCreateModal}
        >
          <Plus aria-hidden="true" className="size-5" />
          <span>Thêm dạng câu hỏi</span>
        </Button>
      </PageHeader>

      {bannerMessage ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-semantic-success/30 bg-semantic-success-bg px-4 py-2.5 text-xs font-medium text-semantic-success"
        >
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs underline"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="rounded-md border border-semantic-error/30 bg-semantic-error-bg p-4 text-sm text-semantic-error"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError.message}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReloadTick((t) => t + 1)}
              className="min-h-9 border-semantic-error/40 bg-surface-card text-xs text-semantic-error hover:bg-semantic-error-bg"
            >
              Thử lại
            </Button>
          </div>
          {loadError.code || loadError.traceId ? (
            <div className="mt-2">
              <TechnicalDetails code={loadError.code} traceId={loadError.traceId} />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          id={searchInputId}
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo mã, tên hoặc mô tả dạng câu hỏi..."
          aria-label="Tìm kiếm dạng câu hỏi"
          wrapperClassName="max-w-2xl flex-1"
          className="text-sm"
        />

        <span className="text-xs tabular-nums text-text-secondary">
          Hiển thị <strong className="font-semibold text-text-primary">{filteredItems.length}</strong> /{' '}
          {items.length} dạng câu hỏi
        </span>
      </div>

      {/* Table / Card List */}
      <Card className="overflow-hidden border-surface-border bg-surface-card shadow-sm">
        <CardContent className="p-0">
          {isLoading && items.length === 0 ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-12 w-full rounded-md" />
              <Skeleton className="h-12 w-full rounded-md" />
              <Skeleton className="h-12 w-full rounded-md" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-10 text-center">
              <Shapes
                aria-hidden="true"
                className="mx-auto size-8 text-text-secondary/50"
              />
              <p className="mt-3 text-sm font-semibold text-text-primary">
                {searchTerm
                  ? 'Không tìm thấy dạng câu hỏi phù hợp'
                  : 'Chưa có dạng câu hỏi nào'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                {searchTerm
                  ? 'Thử nhập từ khóa khác để lọc lại danh mục.'
                  : 'Nhấn "Thêm dạng câu hỏi" ở góc trên để tạo mới.'}
              </p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[700px] table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-surface-border bg-surface-muted text-xs font-semibold text-text-secondary">
                      <th className="w-[280px] px-4 py-3 whitespace-nowrap">Mã định danh</th>
                      <th className="w-[220px] px-4 py-3 whitespace-nowrap">Tên dạng câu hỏi</th>
                      <th className="px-4 py-3">Mô tả</th>
                      <th className="w-[108px] px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {filteredItems
                      .slice(
                        (Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize))) - 1) * pageSize,
                        Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize))) * pageSize
                      )
                      .map((row) => {
                      const isCore = CORE_CODE_SET.has(row.code);

                      return (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-surface-muted/30"
                        >
                          <td className="px-4 py-3">
                            <div className="flex min-w-0 items-center gap-2">
                              <TruncatedText
                                text={row.code}
                                className="inline-block max-w-full rounded border border-surface-border bg-surface-muted px-2 py-0.5 font-mono text-xs font-semibold text-text-primary"
                              />
                              {isCore ? (
                                <Badge variant="outline" className="shrink-0 text-[11px]">
                                  Mặc định
                                </Badge>
                              ) : null}
                              <CopyButton
                                value={row.code}
                                ariaLabel={`Sao chép mã dạng ${row.code}`}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <TruncatedText
                              as="p"
                              text={row.name}
                              className="font-semibold text-text-primary"
                            />
                          </td>
                          <td className="px-4 py-3 text-text-secondary">
                            {row.description ? (
                              <TruncatedText as="p" text={row.description} />
                            ) : (
                              <span className="italic">Chưa có mô tả</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => openEditModal(row)}
                                aria-label={`Chỉnh sửa dạng ${row.name}`}
                                title="Chỉnh sửa"
                                className="size-9"
                              >
                                <Pencil aria-hidden="true" className="size-5" />
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(row);
                                }}
                                aria-label={`Xóa dạng ${row.name}`}
                                title="Xóa"
                                className="size-9 border-semantic-error/30 bg-semantic-error-bg text-semantic-error hover:bg-semantic-error/15 hover:text-semantic-error"
                              >
                                <Trash2 aria-hidden="true" className="size-5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="divide-y divide-surface-border md:hidden">
                {filteredItems
                  .slice(
                    (Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize))) - 1) * pageSize,
                    Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize))) * pageSize
                  )
                  .map((row) => {
                  const isCore = CORE_CODE_SET.has(row.code);

                  return (
                    <div key={row.id} className="space-y-2.5 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <TruncatedText
                              text={row.code}
                              className="inline-block max-w-full rounded border border-surface-border bg-surface-muted px-2 py-0.5 font-mono font-semibold text-text-primary"
                            />
                            {isCore ? (
                              <Badge variant="outline" className="shrink-0 text-[11px]">
                                Mặc định
                              </Badge>
                            ) : null}
                          </div>
                          <TruncatedText
                            as="p"
                            text={row.name}
                            className="text-sm font-semibold text-text-primary"
                          />
                        </div>
                      </div>

                      {row.description ? (
                        <TruncatedText
                          as="p"
                          text={row.description}
                          className="text-text-secondary"
                        />
                      ) : (
                        <p className="italic text-text-secondary">Chưa có mô tả</p>
                      )}

                      <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-2.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => openEditModal(row)}
                          aria-label={`Chỉnh sửa dạng ${row.name}`}
                          title="Chỉnh sửa"
                          className="size-9"
                        >
                          <Pencil aria-hidden="true" className="size-5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(row);
                          }}
                          aria-label={`Xóa dạng ${row.name}`}
                          title="Xóa"
                          className="size-9 border-semantic-error/30 bg-semantic-error-bg text-semantic-error hover:bg-semantic-error/15 hover:text-semantic-error"
                        >
                          <Trash2 aria-hidden="true" className="size-5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationFooter
                page={Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize)))}
                pageSize={pageSize}
                meta={{
                  page: Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize))),
                  page_size: pageSize,
                  total_items: filteredItems.length,
                  total_pages: Math.max(1, Math.ceil(filteredItems.length / pageSize)),
                }}
                itemLabel="dạng câu hỏi"
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Modal */}
      <AccessibleModal
        closeLabel="Đóng hộp thoại"
        isOpen={Boolean(formState)}
        isBusy={isSaving}
        onClose={() => !isSaving && setFormState(null)}
        title={
          formState?.mode === 'edit'
            ? 'Chỉnh sửa dạng câu hỏi'
            : 'Thêm dạng câu hỏi mới'
        }
        description="Mã định danh tự động chuẩn hóa thành chữ in hoa (tối đa 30 ký tự)."
      >
        <form onSubmit={handleSaveForm} className="space-y-4" noValidate>
          {isEditingCoreCode ? (
            <div className="flex items-start gap-2 rounded-md border border-semantic-warning/40 bg-semantic-warning-bg p-3 text-xs text-semantic-warning">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
              <p>
                Đây là mã chuẩn hóa của hệ thống. Thay đổi mã định danh (<span className="font-mono">{formState?.record?.code}</span>) có thể khiến trình biên soạn hoặc chấm điểm tự động không nhận dạng được dạng câu hỏi này.
              </p>
            </div>
          ) : null}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor={codeInputId}
                className="block text-xs font-semibold text-text-primary"
              >
                Mã dạng câu hỏi <span className="text-semantic-error">*</span>
              </label>
              <span
                className={cn(
                  'text-[12px] tabular-nums',
                  draftCode.trim().length > 30
                    ? 'font-semibold text-semantic-error'
                    : 'text-text-secondary'
                )}
              >
                {draftCode.trim().length} / 30
              </span>
            </div>
            <Input
              id={codeInputId}
              value={draftCode}
              onChange={(e) => {
                setDraftCode(e.target.value.toUpperCase());
                if (fieldErrors.code) {
                  setFieldErrors((prev) => ({ ...prev, code: undefined }));
                }
                if (formError) setFormError(null);
              }}
              placeholder="Ví dụ: ORDERING hoặc TRUE_FALSE"
              aria-invalid={Boolean(fieldErrors.code)}
              aria-describedby={fieldErrors.code ? codeErrorId : undefined}
              className={cn(
                'min-h-10 font-mono text-xs uppercase',
                fieldErrors.code && 'border-semantic-error focus-visible:ring-semantic-error'
              )}
              required
            />
            {fieldErrors.code ? (
              <p
                id={codeErrorId}
                role="alert"
                className="mt-1 text-xs font-medium text-semantic-error"
              >
                {fieldErrors.code}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor={nameInputId}
                className="block text-xs font-semibold text-text-primary"
              >
                Tên hiển thị <span className="text-semantic-error">*</span>
              </label>
              <span
                className={cn(
                  'text-[12px] tabular-nums',
                  draftName.trim().length > 100
                    ? 'font-semibold text-semantic-error'
                    : 'text-text-secondary'
                )}
              >
                {draftName.trim().length} / 100
              </span>
            </div>
            <Input
              id={nameInputId}
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
                if (formError) setFormError(null);
              }}
              placeholder="Ví dụ: Sắp xếp thứ tự"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? nameErrorId : undefined}
              className={cn(
                'min-h-10 text-xs',
                fieldErrors.name && 'border-semantic-error focus-visible:ring-semantic-error'
              )}
              required
            />
            {fieldErrors.name ? (
              <p
                id={nameErrorId}
                role="alert"
                className="mt-1 text-xs font-medium text-semantic-error"
              >
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor={descInputId}
              className="mb-1 block text-xs font-semibold text-text-primary"
            >
              Mô tả
            </label>
            <Textarea
              id={descInputId}
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
              placeholder="Mô tả ngắn gọn cách sử dụng hoặc quy cách dữ liệu..."
              rows={3}
              className="text-xs"
            />
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-semantic-error/30 bg-semantic-error-bg p-3 text-xs text-semantic-error"
            >
              <p>{formError.message}</p>
              {formError.code || formError.traceId ? (
                <div className="mt-1.5">
                  <TechnicalDetails code={formError.code} traceId={formError.traceId} />
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFormState(null)}
              disabled={isSaving}
              className="min-h-9 text-xs"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSaving}
              className="min-h-9 text-xs font-semibold"
            >
              {isSaving
                ? 'Đang lưu...'
                : formState?.mode === 'edit'
                  ? 'Lưu thay đổi'
                  : 'Tạo dạng câu hỏi'}
            </Button>
          </div>
        </form>
      </AccessibleModal>

      {/* Delete Confirmation Modal */}
      <AccessibleModal
        closeLabel="Đóng hộp thoại"
        isOpen={Boolean(deleteTarget)}
        isBusy={isDeleting}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        title="Xác nhận xóa dạng câu hỏi"
        description={
          deleteTarget
            ? `Bạn sắp ngừng sử dụng dạng câu hỏi "${deleteTarget.name}" (${deleteTarget.code}).`
            : undefined
        }
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-text-secondary">
            Thao tác xóa chỉ thực hiện được khi chưa có câu hỏi hoặc ma trận đề thi nào tham chiếu đến dạng này.
          </p>

          {deleteError ? (
            <div
              role="alert"
              className="rounded-md border border-semantic-error/30 bg-semantic-error-bg p-3 text-xs text-semantic-error"
            >
              <p>{deleteError.message}</p>
              {deleteError.code || deleteError.traceId ? (
                <div className="mt-1.5">
                  <TechnicalDetails
                    code={deleteError.code}
                    traceId={deleteError.traceId}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-surface-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
              className="min-h-9 text-xs"
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="min-h-9 text-xs font-semibold"
            >
              {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}
            </Button>
          </div>
        </div>
      </AccessibleModal>
    </div>
  );
}
