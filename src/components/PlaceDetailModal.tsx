"use client";

import { useEffect, useId, useRef } from "react";
import { Clock, Globe, MapPin, Phone, Star, X } from "lucide-react";

import type { PlaceResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { resolveFailureLabel } from "@/lib/ui/failure-labels";

interface PlaceDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  place: PlaceResult | null;
}

function getFocusableElements(container: HTMLElement | null) {
  if (!container) return [];
  const selectors = [
    "a[href]",
    "button:not([disabled])",
    "textarea:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
  ].join(",");

  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (element) => !element.hasAttribute("disabled") && element.getAttribute("aria-hidden") !== "true"
  );
}

export function PlaceDetailModal({ isOpen, onClose, place }: PlaceDetailModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedElementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    lastFocusedElementRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = getFocusableElements(dialogRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
      const lastIndex = focusable.length - 1;

      if (event.shiftKey) {
        if (currentIndex <= 0) {
          event.preventDefault();
          focusable[lastIndex]?.focus();
        }
        return;
      }

      if (currentIndex === lastIndex) {
        event.preventDefault();
        focusable[0]?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      lastFocusedElementRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen || !place) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        aria-label="Detay penceresini kapat"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border/10 bg-[#121212] shadow-2xl animate-in fade-in zoom-in-95 duration-300"
      >
        <div className="relative h-32 bg-gradient-to-r from-primary/20 to-purple-500/20">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-full bg-black/40 p-2 text-foreground backdrop-blur-md transition-colors hover:bg-black/60"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute -bottom-10 left-6">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-[#121212] bg-[#1c1c1c] shadow-xl">
              <span className="text-3xl font-bold text-primary">{place.name.charAt(0)}</span>
            </div>
          </div>
        </div>

        <div className="px-6 pb-8 pt-12">
          <div className="mb-6 flex flex-col gap-2">
            <h2 id={titleId} className="text-2xl font-bold text-foreground">
              {place.name}
            </h2>
            <div className="flex flex-wrap gap-2">
              {place.business_status ? (
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    place.business_status === "OPERATIONAL"
                      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
                      : "border-red-500/20 bg-red-500/10 text-red-400"
                  )}
                >
                  {place.business_status === "OPERATIONAL" ? "Faal Isletme" : "Kapali / Bilinmiyor"}
                </span>
              ) : null}
              {place.types?.slice(0, 3).map((type) => (
                <span
                  key={type}
                  className="rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-0.5 text-xs font-medium capitalize text-blue-300"
                >
                  {type.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          </div>

          <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-4">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Iletisim</h3>

              <div className="flex items-start gap-3 text-sm text-foreground/90">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{place.formatted_address}</span>
              </div>

              {place.formatted_phone_number ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-3 text-sm text-foreground/90">
                    <Phone className="h-4 w-4 shrink-0 text-primary" />
                    <span>{place.formatted_phone_number}</span>
                  </div>
                  {place.phones && place.phones.length > 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Bulunan telefonlar: {place.phones.slice(0, 3).join(", ")}
                      {place.phones.length > 3 ? ` +${place.phones.length - 3}` : ""}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Phone className="h-4 w-4 shrink-0 opacity-50" />
                  <span>Telefon yok</span>
                </div>
              )}

              {place.website ? (
                <a
                  href={place.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-sm text-blue-400 transition-colors hover:text-blue-300"
                >
                  <Globe className="h-4 w-4 shrink-0" />
                  <span className="max-w-[200px] truncate">{place.website.replace(/^https?:\/\//, "")}</span>
                </a>
              ) : (
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <Globe className="h-4 w-4 shrink-0 opacity-50" />
                  <span>Web sitesi yok</span>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Performans</h3>

              <div className="flex items-center gap-4">
                <div className="flex flex-col">
                  <span className="flex items-center gap-2 text-3xl font-bold text-foreground">
                    {place.rating || "-"} <Star className="h-6 w-6 fill-current text-yellow-500" />
                  </span>
                  <span className="text-xs text-muted-foreground">Ortalama puan</span>
                </div>
                <div className="h-10 w-px bg-white/10" />
                <div className="flex flex-col">
                  <span className="text-3xl font-bold text-foreground">{place.user_ratings_total || 0}</span>
                  <span className="text-xs text-muted-foreground">Toplam yorum</span>
                </div>
              </div>

              {place.opening_hours?.open_now !== undefined ? (
                <div className="mt-4 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className={cn("text-sm font-medium", place.opening_hours.open_now ? "text-green-400" : "text-red-400")}>
                    Su an {place.opening_hours.open_now ? "Acik" : "Kapali"}
                  </span>
                </div>
              ) : null}
            </div>

            {place.scrapeStatus && place.scrapeStatus !== "PENDING" ? (
              <div className="col-span-full space-y-2">
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Kazima Durumu</h3>
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                      place.scrapeStatus === "COMPLETED"
                        ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
                        : place.scrapeStatus === "PROCESSING" || place.scrapeStatus === "QUEUED"
                          ? "border-blue-500/20 bg-blue-500/10 text-blue-300"
                          : "border-amber-500/20 bg-amber-500/10 text-amber-300"
                    )}
                  >
                    {place.scrapeStatus === "COMPLETED"
                      ? "Tamamlandi"
                      : place.scrapeStatus === "PROCESSING"
                        ? "Isleniyor"
                        : place.scrapeStatus === "QUEUED"
                          ? "Kuyrukta"
                          : place.scrapeStatus === "FAILED"
                            ? "Basarisiz"
                            : place.scrapeStatus === "SKIPPED"
                              ? "Atlandi"
                              : place.scrapeStatus}
                  </span>
                  {place.scrapeFailureCode && place.scrapeFailureCode !== "NONE" ? (
                    <span className="text-xs text-foreground/50">{resolveFailureLabel(place.scrapeFailureCode)}</span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex gap-3 border-t border-border/10 pt-6">
            {place.location ? (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${place.location.latitude},${place.location.longitude}&query_place_id=${place.place_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-border/10 bg-white/5 py-3 font-medium text-foreground transition-all hover:bg-white/10"
              >
                <MapPin className="h-4 w-4" /> Google Maps'te Ac
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
