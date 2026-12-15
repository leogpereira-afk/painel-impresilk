import {
  DoorOpen,
  PackageCheck,
  Factory,
  Building2,
  Crown,
  Handshake,
  Headset,
  Wallet,
  PenTool,
  Workflow,
  Printer,
  ScanLine,
  Scissors,
  Combine,
  Wrench,
  Boxes,
  PaintRoller,
  Truck,
} from 'lucide-react';
const icones = {
  portas: DoorOpen,
  suprimentos: PackageCheck,
  interna: Factory,
  diretoria: Crown,
  comercial: Handshake,
  recepcao: Headset,
  financeiro: Wallet,
  arte: PenTool,
  producao: Workflow,
  impressao: Printer,
  laser: ScanLine,
  acabamento: Scissors,
  router: Combine,
  serralheria: Wrench,
  montagem: Boxes,
  pintura: PaintRoller,
  instalacao: Truck,
};
export function IconeSetor({ id }) {
  const Icone = icones[id] || Building2;
  return (
    <span aria-hidden="true" className="ov-simbolo">
      <Icone />
    </span>
  );
}
