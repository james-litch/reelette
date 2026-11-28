"use client"

import type { RefObject } from "react"

import { updateRequest } from "@/app/rooms/[roomId]/requests-actions"
import { RequestDialog } from "@/components/requests/request-dialog"
import { useRequestors } from "@/components/requests/use-requestors"
import type { MovieRequest } from "@/lib/requests/types"

export function EditRequestDialog({
  request,
  onClose,
  returnFocusRef,
}: {
  request: MovieRequest
  onClose: () => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
}) {
  const { requestors } = useRequestors(request.room_id)

  return (
    <RequestDialog
      mode="edit"
      roomId={request.room_id}
      movie={request}
      genres={request.genres}
      requestors={requestors}
      initialRequestor={request.requestor_name}
      initialTags={request.tags}
      save={updateRequest.bind(null, request.room_id, request.id)}
      onClose={onClose}
      onSaved={onClose}
      returnFocusRef={returnFocusRef}
    />
  )
}
