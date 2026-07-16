/**
 * CorrectInvoiceModal Component — C1 Correction (Reemit) Flow
 *
 * Allows user to edit rejected invoice data and reemit.
 * Enforces F3: gate confirmation required before emission.
 *
 * Flow:
 * 1. Load original invoice data
 * 2. User edits problematic fields
 * 3. [Guardar cambios] → validates + creates agent_action
 * 4. User confirms gate (checkbox + [Reemitir])
 * 5. Backend: verifyGateConfirmation + emit corrected invoice
 */

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Loader2, AlertCircle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { useToast } from '@/hooks/use-toast'
import { supabase } from '@/integrations/supabase/client'

interface Invoice {
  id: string
  invoice_number: string
  receiver_nif?: string
  receiver_name?: string
  total_with_tax: number
  rejection_reason_code?: string
  rejection_reason_message?: string
}

interface CorrectInvoiceModalProps {
  invoice: Invoice
  onClose: () => void
  onSuccess: () => void
}

export function CorrectInvoiceModal({
  invoice,
  onClose,
  onSuccess,
}: CorrectInvoiceModalProps) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      receiver_nif: invoice.receiver_nif || '',
      receiver_name: invoice.receiver_name || '',
    },
  })

  const [gateConfirmed, setGateConfirmed] = useState(false)
  const [reemitting, setReemitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useToast()

  // ─────────────────────────────────────────────────────────────────────────
  // Step 1: Save changes (create pending agent_action)
  // ─────────────────────────────────────────────────────────────────────────

  const onSaveChanges = handleSubmit(async (data) => {
    setError(null)

    try {
      // Create pending agent_action for this correction attempt
      const { data: action, error: actionError } = await supabase
        .from('agent_actions')
        .insert({
          salon_id: (invoice as any).salon_id, // From context
          action_type: 'invoice_emission',
          status: 'pending', // Will be confirmed by user checkbox
          params: {
            original_invoice_id: invoice.id,
            corrections: data,
          },
        })
        .select('id')
        .single()

      if (actionError || !action) {
        throw new Error(`Failed to create gate action: ${actionError?.message}`)
      }

      // Store action ID for next step
      (invoice as any)._pendingAgentActionId = action.id

      toast({
        title: 'Cambios guardados',
        description: 'Revisa y confirma para reemitir la factura.',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar cambios')
    }
  })

  // ─────────────────────────────────────────────────────────────────────────
  // Step 2: Reemit (F3 gate verification + emission)
  // ─────────────────────────────────────────────────────────────────────────

  const onReemit = async () => {
    if (!gateConfirmed) {
      setError('Debes confirmar los cambios antes de reemitir.')
      return
    }

    if (!(invoice as any)._pendingAgentActionId) {
      setError('Falta la confirmación de cambios. Guarda primero.')
      return
    }

    setReemitting(true)
    setError(null)

    try {
      // F3 STRUCTURAL INVARIANT: Verify gate confirmation
      // Backend will verify status='confirmed' before emission
      // This is a call to the correction handler with gate action ID

      const response = await fetch('/api/invoices/correct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice.id,
          agentActionId: (invoice as any)._pendingAgentActionId,
          gateConfirmed: true, // User has checked the checkbox
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Reemisión fallida')
      }

      const result = await response.json()

      toast({
        title: 'Factura reemitida',
        description: `Nueva factura: ${result.newInvoiceNumber}`,
      })

      onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error desconocido')
    } finally {
      setReemitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Corregir factura rechazada</DialogTitle>
          <DialogDescription>Factura {invoice.invoice_number}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Error message */}
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* Rejection reason */}
          <div className="rounded bg-red-50 p-3 text-sm">
            <div className="font-semibold text-red-900">Motivo del rechazo</div>
            <p className="mt-1 text-red-800">{invoice.rejection_reason_message}</p>
          </div>

          {/* Form */}
          <form onSubmit={onSaveChanges} className="space-y-3">
            <div>
              <Label htmlFor="receiver_nif">NIF del cliente</Label>
              <Input
                id="receiver_nif"
                {...register('receiver_nif', { required: 'NIF requerido' })}
                placeholder="Ej: 12345678A"
              />
              {errors.receiver_nif && (
                <p className="mt-1 text-sm text-red-500">{errors.receiver_nif.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="receiver_name">Nombre del cliente</Label>
              <Input
                id="receiver_name"
                {...register('receiver_name', { required: 'Nombre requerido' })}
                placeholder="Ej: Juan García"
              />
              {errors.receiver_name && (
                <p className="mt-1 text-sm text-red-500">{errors.receiver_name.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar cambios
            </Button>
          </form>

          {/* Gate confirmation (F3 invariant) */}
          <div className="space-y-2 rounded border-l-4 border-yellow-400 bg-yellow-50 p-3">
            <div className="text-sm font-semibold text-yellow-900">
              Confirmación de revisión
            </div>
            <label className="flex items-start gap-2 text-sm text-yellow-800">
              <Checkbox
                checked={gateConfirmed}
                onCheckedChange={(checked) => setGateConfirmed(checked as boolean)}
              />
              <span>
                He revisado los cambios y confirmo que la factura corregida es exacta y lista
                para reemitir.
              </span>
            </label>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={reemitting}>
            Cancelar
          </Button>
          <Button onClick={onReemit} disabled={!gateConfirmed || reemitting}>
            {reemitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Reemitir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
