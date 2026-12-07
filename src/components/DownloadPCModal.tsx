import React, { useState } from 'react';
import {
  Box,
  Check,
  Download,
  FileCode2,
  Image as ImageIcon,
  MonitorDown,
  Save,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DownloadPCModalProps {
  open: boolean;
  projectName: string;
  onClose: () => void;
  onExportOBJ: () => void;
  onExportGLTF: () => void;
  onExportProject: () => void;
  onExportPNG: () => void;
}

export const DownloadPCModal: React.FC<DownloadPCModalProps> = ({
  open,
  projectName,
  onClose,
  onExportOBJ,
  onExportGLTF,
  onExportProject,
  onExportPNG,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installDone, setInstallDone] = useState(false);

  if (!open) return null;

  const handleInstallClick = async () => {
    const ok = await install();
    if (ok) {
      setInstallDone(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="download-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              Exportar Projeto e Instalar no PC
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Projeto atual: {projectName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Desktop App Installation Section */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Instalar Aplicativo Desktop (Offline no PC)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Instale o ArqSketch 3D como aplicativo independente no Windows,
                  macOS ou Linux com ícone na Área de Trabalho e funcionamento offline.
                </p>
              </div>
              {isInstalled || installDone ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 border border-emerald-200 whitespace-nowrap">
                  <Check className="h-3.5 w-3.5" />
                  Instalado
                </span>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
                >
                  <MonitorDown className="h-4 w-4" />
                  Instalar no PC
                </button>
              ) : null}
            </div>

            {!isInstalled && !installDone && !isInstallable && (
              <div className="mt-3 border-t border-slate-200 pt-3 text-xs text-slate-600 leading-relaxed">
                {isIOS ? (
                  <span>
                    No Safari, toque em <strong>Compartilhar</strong> e depois em{' '}
                    <strong>Adicionar à Tela de Início</strong>.
                  </span>
                ) : (
                  <span>
                    No Chrome ou Microsoft Edge no PC: abra em uma nova aba e clique
                    no ícone <strong>Instalar ArqSketch 3D</strong> na barra de
                    endereços (ou menu <strong>⋮ → Salvar e compartilhar → Instalar aplicativo</strong>).
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 3D & CAD File Exports */}
          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-3">
              Salvar e Exportar Arquivos
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  onExportProject();
                  onClose();
                }}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left hover:border-sky-600 hover:bg-sky-50/40 transition-colors"
              >
                <Save className="h-5 w-5 shrink-0 text-sky-700" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">
                    Salvar Projeto (.JSON)
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Salve camadas, cotas e materiais para reabrir
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportPNG();
                  onClose();
                }}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left hover:border-sky-600 hover:bg-sky-50/40 transition-colors"
              >
                <ImageIcon className="h-5 w-5 shrink-0 text-sky-700" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">
                    Captura Limpa (.PNG)
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Render sem marcadores de edição
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportOBJ();
                  onClose();
                }}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left hover:border-sky-600 hover:bg-sky-50/40 transition-colors"
              >
                <Box className="h-5 w-5 shrink-0 text-slate-700" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">
                    Exportar Geometria (.OBJ)
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Compatível com SketchUp, Blender e CAD
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportGLTF();
                  onClose();
                }}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left hover:border-sky-600 hover:bg-sky-50/40 transition-colors"
              >
                <FileCode2 className="h-5 w-5 shrink-0 text-slate-700" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900">
                    Exportar Cena 3D (.GLTF)
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    Geometria + materiais PBR e transparências
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-3 bg-slate-50 rounded-b-xl">
          <span className="text-xs text-slate-500">
            Ctrl+S salva em .JSON · Camadas ocultas não entram em .OBJ/.GLTF
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};
