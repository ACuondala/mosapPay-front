import { useState, useEffect, useRef } from "react";
import { Upload, FileText, Trash2, Download, Loader2, File, Image as ImageIcon, Eye, EyeOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getErrorMessage } from "@/integrations/api/client";
import { farmerProfileApi, type ProfileDocument } from "@/integrations/api/farmerProfile";
import { toast } from "sonner";

const formatSize = (bytes: number | null) => {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

interface FarmerDocumentsProps {
  farmerId: string;
  /** Documentos do perfil (/farmers/{id}/profile). */
  documents: ProfileDocument[];
  documentTypes: Array<{ value: string; label: string }>;
  canEdit: boolean;
  /** Chamado depois de enviar ou apagar, para recarregar o perfil. */
  onChange: () => void;
}

/**
 * Documentos do agricultor. A API guarda o ficheiro, gera o caminho e valida
 * o tipo e o tamanho; os ficheiros exigem o token, por isso são lidos como
 * blob e mostrados por object URL.
 */
export default function FarmerDocuments({ farmerId, documents: docs, documentTypes, canEdit, onChange }: FarmerDocumentsProps) {
  const [uploading, setUploading] = useState(false);
  const [fileType, setFileType] = useState("outro");
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const createdUrls = useRef<string[]>([]);
  const loading = false;

  useEffect(() => () => createdUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const getPreviewUrl = async (doc: ProfileDocument): Promise<string | null> => {
    if (previewUrls[doc.id]) return previewUrls[doc.id];
    const blob = await farmerProfileApi.fetchFile(doc.url);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    createdUrls.current.push(url);
    setPreviewUrls((prev) => ({ ...prev, [doc.id]: url }));
    return url;
  };

  // Miniaturas das imagens.
  useEffect(() => {
    docs.filter((d) => d.is_image && !previewUrls[d.id]).forEach((d) => { void getPreviewUrl(d); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  const isImage = (doc: ProfileDocument) => doc.is_image;
  const isPdf = (doc: ProfileDocument) => doc.is_pdf;
  const fileIcon = (doc: ProfileDocument) => (doc.is_image ? ImageIcon : doc.is_pdf ? FileText : File);

  const togglePreview = async (doc: ProfileDocument) => {
    if (expandedId === doc.id) {
      setExpandedId(null);
      return;
    }
    if (await getPreviewUrl(doc)) setExpandedId(doc.id);
    else toast.error("Não foi possível abrir o documento");
  };

  const openLightbox = async (doc: ProfileDocument) => {
    const url = await getPreviewUrl(doc);
    if (url) setLightboxUrl(url);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      await farmerProfileApi.uploadDocument(farmerId, file, fileType);
      toast.success("Documento carregado com sucesso");
      onChange();
    } catch (err) {
      toast.error("Erro ao carregar documento: " + getErrorMessage(err));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDownload = async (doc: ProfileDocument) => {
    const blob = await farmerProfileApi.fetchFile(doc.url);
    if (!blob) {
      toast.error("Erro ao descarregar o documento");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.file_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDelete = async (doc: ProfileDocument) => {
    try {
      await farmerProfileApi.deleteDocument(doc.id);
      toast.success("Documento apagado");
      onChange();
    } catch (err) {
      toast.error("Erro ao apagar documento: " + getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-heading font-semibold text-lg">Documentos</h3>
      </div>

      {/* Upload area */}
      {canEdit && (
      <Card className="p-4 border-dashed border-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1 space-y-2">
            <p className="text-sm font-medium">Carregar novo documento</p>
            <p className="text-xs text-muted-foreground">PDF, imagens (JPEG, PNG, WebP) ou Word até 10 MB</p>
          </div>
          <div className="flex items-end gap-2">
            <Select value={fileType} onValueChange={setFileType}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {documentTypes.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="gap-2"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {uploading ? "A carregar..." : "Escolher Ficheiro"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
              onChange={handleUpload}
            />
          </div>
        </div>
      </Card>
      )}

      {/* Document list */}
      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : docs.length === 0 ? (
        <Card className="p-8 text-center">
          <FileText className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Nenhum documento carregado</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {docs.map((doc) => {
            const Icon = fileIcon(doc);
            const canPreview = isImage(doc) || isPdf(doc);
            const isExpanded = expandedId === doc.id;
            const url = previewUrls[doc.id];

            return (
              <Card key={doc.id} className="overflow-hidden hover:bg-muted/30 transition-colors">
                <div className="p-3 flex items-center gap-3">
                  {/* Thumbnail for images */}
                  {isImage(doc) && url ? (
                    <img
                      src={url}
                      alt={doc.file_name}
                      className="h-10 w-10 rounded-lg object-cover flex-shrink-0 border border-border cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all"
                      onClick={() => openLightbox(doc)}
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{doc.file_name}</p>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                      <span className="px-1.5 py-0.5 rounded bg-accent text-accent-foreground font-medium">
                        {doc.file_type_label}
                      </span>
                      <span>{formatSize(doc.file_size)}</span>
                      <span>{new Date(doc.created_at).toLocaleDateString("pt")}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {canPreview && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => togglePreview(doc)} title="Pré-visualizar">
                        {isExpanded ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDownload(doc)}>
                      <Download className="h-4 w-4" />
                    </Button>
                    {canEdit && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => handleDelete(doc)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Inline preview */}
                {isExpanded && url && (
                  <div className="border-t border-border bg-muted/20 p-3">
                    {isImage(doc) ? (
                      <img
                        src={url}
                        alt={doc.file_name}
                        className="max-h-[400px] mx-auto rounded-lg object-contain cursor-pointer hover:opacity-90 transition-opacity"
                        onClick={() => setLightboxUrl(url)}
                      />
                    ) : isPdf(doc) ? (
                      <iframe
                        src={url}
                        className="w-full h-[500px] rounded-lg border border-border"
                        title={doc.file_name}
                      />
                    ) : null}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-background/80 backdrop-blur-sm border border-border flex items-center justify-center hover:bg-background transition-colors"
            onClick={() => setLightboxUrl(null)}
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Preview"
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
