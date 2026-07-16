/**
 * InvoiceCard Component — C1 Rejection Status Display
 *
 * Shows invoice status with rejection badge (red) if rejected.
 * Expandable for rejection details + action buttons.
 * Respects F3 invariant: gate verification required before reemit.
 */

import { useState } from 'react'
import { AlertCircle, ChevronDown, Edit2, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/date-utils'
import { CorrectInvoiceModal } from './CorrectInvoiceModal'

export interface Invoice {
  id: string
  invoice_number: string
  total_with_tax: number
  verifacti_status: 'pending' | 'accepted' | 'rejected' | 'cancelled'
  rejection_at?: string
  rejection_reason_code?: string
  rejection_reason_message?: string
  rejection_attempt_count?: number
  requires_manual_review?: boolean
  rejection_delivered_to_client?: boolean
}

interface InvoiceCardProps {
  invoice: Invoice
  onRefresh?: () => void
}

export function InvoiceCard({ invoice, onRefresh }: InvoiceCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [showCorrectionModal, setShowCorrectionModal] = useState(false)

  const isRejected = invoice.verifacti_status === 'rejected'
  const isEscalated = invoice.requires_manual_review === true
  const attemptCount = invoice.rejection_attempt_count || 0
  const canReemit = !isEscalated && attemptCount < 3

  // Format status badge
  const getStatusBadge = () => {
    if (isEscalated) {
      return <Badge variant="destructive">🔴 Bloqueada — Revisión manual</Badge>
    }
    if (isRejected) {
      return (
        <Badge variant="warning">
          ⚠️ Rechazada {attemptCount > 0 && `(intento ${attemptCount}/3)`}
        </Badge>
      )
    }
    if (invoice.verifacti_status === 'accepted') {
      return <Badge variant="success">✓ Aceptada</Badge>
    }
    return <Badge variant="secondary">⏳ Pendiente</Badge>
  }

  return (
    <>
      <Card className={isRejected ? 'border-red-300 bg-red-50' : ''}>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <CardTitle className="text-sm">Factura {invoice.invoice_number}</CardTitle>
              <div className="mt-2 text-2xl font-bold">{invoice.total_with_tax.toFixed(2)}€</div>
            </div>
            <div className="text-right">{getStatusBadge()}</div>
          </div>
        </CardHeader>

        {isRejected && (
          <CardContent className="pb-4">
            {/* Rejection details (collapsible) */}
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="flex w-full items-center gap-2 rounded bg-red-100 px-3 py-2 text-sm text-red-900 hover:bg-red-200"
            >
              <AlertCircle className="h-4 w-4" />
              <span className="flex-1 text-left">
                {isEscalated
                  ? 'Bloqueada tras múltiples rechazos'
                  : `AEAT rechazó: ${invoice.rejection_reason_code}`}
              </span>
              <ChevronDown className={`h-4 w-4 transition ${isExpanded ? 'rotate-180' : ''}`} />
            </button>

            {/* Expanded details */}
            {isExpanded && (
              <div className="mt-3 space-y-3 rounded bg-white p-3 text-sm">
                <div>
                  <div className="font-semibold text-gray-700">Motivo del rechazo</div>
                  <p className="mt-1 text-gray-600">{invoice.rejection_reason_message}</p>
                </div>

                {invoice.rejection_at && (
                  <div>
                    <div className="font-semibold text-gray-700">Fecha del rechazo</div>
                    <p className="mt-1 text-gray-600">{formatDate(invoice.rejection_at)}</p>
                  </div>
                )}

                {attemptCount > 0 && (
                  <div>
                    <div className="font-semibold text-gray-700">Intentos: {attemptCount}/3</div>
                    {attemptCount >= 3 && (
                      <p className="mt-1 text-sm text-red-600 font-semibold">
                        Límite alcanzado. Requiere revisión manual.
                      </p>
                    )}
                  </div>
                )}

                {invoice.rejection_delivered_to_client && (
                  <div className="rounded bg-yellow-50 p-2 text-yellow-800">
                    ℹ️ Factura ya entregada al cliente. Se requiere rectificativa (R1-R5).
                  </div>
                )}

                {/* Action buttons */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {canReemit ? (
                    <>
                      <Button
                        size="sm"
                        onClick={() => setShowCorrectionModal(true)}
                        className="gap-1"
                      >
                        <Edit2 className="h-4 w-4" />
                        Editar y Reemitir
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => onRefresh?.()}>
                        Actualizar estado
                      </Button>
                    </>
                  ) : (
                    <>
                      {invoice.rejection_delivered_to_client ? (
                        <Button size="sm" variant="outline" className="gap-1">
                          <Phone className="h-4 w-4" />
                          Contactar equipo (Rectificativa)
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" className="gap-1">
                          <Phone className="h-4 w-4" />
                          Contactar soporte
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Correction modal (reemit) */}
      {showCorrectionModal && (
        <CorrectInvoiceModal
          invoice={invoice}
          onClose={() => setShowCorrectionModal(false)}
          onSuccess={() => {
            setShowCorrectionModal(false)
            onRefresh?.()
          }}
        />
      )}
    </>
  )
}
