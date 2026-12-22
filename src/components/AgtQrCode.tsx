import { QRCodeSVG } from "qrcode.react";
// Embebido no bundle (data URL): funciona também na janela de impressão, que não tem origem.
import agtLogo from "@/assets/logo_agt.png?inline";

/**
 * QR de consulta da factura no portal da AGT, com o logo da AGT ao centro
 * (especificação AGT: nível de correcção M, logo abaixo de 20% da imagem).
 * O conteúdo é o `qr_payload` devolvido pela API.
 */
const LOGO_RATIO = 0.18;

export function AgtQrCode({ value, size = 80 }: { value: string; size?: number }) {
  const logo = Math.round(size * LOGO_RATIO);
  return (
    <QRCodeSVG
      value={value}
      size={size}
      level="M"
      marginSize={0}
      imageSettings={{ src: agtLogo, width: logo, height: logo, excavate: true }}
      role="img"
      aria-label="Código QR de consulta da factura na AGT"
    />
  );
}
