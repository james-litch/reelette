"use client"

import { useActionState, useId, useState, type RefObject } from "react"
import { LoaderCircle, Plus } from "lucide-react"

import { MoviePoster } from "@/components/movies/movie-poster"
import { RequestTagsField } from "@/components/requests/request-tags-field"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item"
import {
  REQUESTOR_NAME_MAX_LENGTH,
  type RequestFormState,
} from "@/lib/requests/types"

export function RequestDialog({
  mode,
  roomId,
  movie,
  genres,
  requestors,
  initialRequestor = "",
  initialTags,
  save,
  onClose,
  onSaved,
  returnFocusRef,
}: {
  mode: "add" | "edit"
  roomId: string
  movie: { title: string; poster_path: string | null }
  genres: string[]
  requestors: { names: string[]; error?: string; loading: boolean }
  initialRequestor?: string
  initialTags?: string[]
  save: (
    previous: RequestFormState,
    formData: FormData
  ) => Promise<RequestFormState>
  onClose: () => void
  onSaved: (requestor: string) => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
}) {
  const id = useId()
  const [name, setName] = useState(initialRequestor)
  const [selectedName, setSelectedName] = useState<string | null>(
    initialRequestor || null
  )
  const [state, action, pending] = useActionState<RequestFormState, FormData>(
    async (previous, formData) => {
      try {
        const result = await save(previous, formData)
        if (result.success) onSaved(name.trim())
        return result
      } catch {
        return { error: "We couldn’t save your request. Please try again." }
      }
    },
    {}
  )

  const typedName = name.trim()
  const newName =
    typedName &&
    !requestors.names.some(
      (item) => item.toLowerCase() === typedName.toLowerCase()
    )
      ? typedName
      : null
  const options = newName ? [...requestors.names, newName] : requestors.names

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent finalFocus={returnFocusRef} showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle className="text-xl">
            {mode === "edit" ? "Edit request" : "Add request"}
          </DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? "Update the requestor or tags for this movie."
              : "Choose who requested this movie."}
          </DialogDescription>
        </DialogHeader>
        <Item className="items-start border-0 p-0">
          <ItemMedia>
            <MoviePoster
              path={movie.poster_path}
              title={movie.title}
              className="w-24"
              sizes="80px"
            />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="text-lg">{movie.title}</ItemTitle>
            <div className="flex flex-wrap gap-1.5">
              {genres.map((genre) => (
                <Badge key={genre} variant="secondary">
                  {genre}
                </Badge>
              ))}
            </div>
          </ItemContent>
        </Item>
        <form action={action} className="flex flex-col gap-6">
          <input type="hidden" name="requestor" value={typedName} />
          <FieldGroup>
            <Field
              data-invalid={Boolean(state.requestorError)}
              data-disabled={pending}
            >
              <FieldLabel htmlFor={id}>Requestor name</FieldLabel>
              <Combobox
                items={options}
                value={selectedName}
                onValueChange={(value) => {
                  setSelectedName(value)
                  setName(value ?? "")
                }}
                inputValue={name}
                onInputValueChange={setName}
                disabled={pending}
              >
                <ComboboxInput
                  id={id}
                  placeholder="Select or add a name…"
                  autoComplete="off"
                  maxLength={REQUESTOR_NAME_MAX_LENGTH}
                  aria-invalid={Boolean(state.requestorError)}
                  aria-describedby={`${id}-description${state.requestorError ? ` ${id}-error` : ""}`}
                />
                <ComboboxContent>
                  <ComboboxEmpty>
                    {requestors.loading
                      ? "Loading names…"
                      : "Type a name to add a requestor."}
                  </ComboboxEmpty>
                  <ComboboxList>
                    {(option: string) => (
                      <ComboboxItem key={option} value={option}>
                        {option === newName ? (
                          <>
                            <Plus aria-hidden="true" /> Add “{option}”
                          </>
                        ) : (
                          option
                        )}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              <FieldDescription id={`${id}-description`}>
                {requestors.error ??
                  "Select a previous requestor or enter a new name."}
              </FieldDescription>
              {state.requestorError && (
                <FieldError id={`${id}-error`}>
                  {state.requestorError}
                </FieldError>
              )}
            </Field>
            <RequestTagsField
              key={roomId}
              roomId={roomId}
              initialTags={initialTags}
              disabled={pending}
              error={state.tagsError}
            />
          </FieldGroup>
          {state.error && <FieldError role="alert">{state.error}</FieldError>}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending || !typedName}
              aria-busy={pending}
            >
              {pending && (
                <LoaderCircle
                  data-icon="inline-start"
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {pending
                ? "Saving…"
                : mode === "edit"
                  ? "Save changes"
                  : "Add request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
