"use client";

import { Search, Loader2, History, X } from "lucide-react";
import {
  useState,
  useMemo,
  useEffect,
  type FormEvent,
  type MouseEvent,
} from "react";
import { cn } from "@/lib/utils";
import {
  Country,
  State,
  City,
  type ICountry,
  type IState,
  type ICity,
} from "country-state-city";
import { CONTINENTS, COUNTRY_CONTINENT_MAP } from "@/lib/continents";

interface SearchFormProps {
  onSearch: (
    city: string,
    keyword: string,
    options?: SearchFormSearchOptions,
  ) => void;
  isLoading: boolean;
  disabled?: boolean;
  disabledMessage?: string;
  showRecentSearches?: boolean;
}

export interface SearchGeoContext {
  countryCode: string;
  stateCode?: string;
  cityName?: string;
}

export interface SearchFormSearchOptions {
  useMapScraper?: boolean;
  geoContext?: SearchGeoContext;
}

interface SearchHistoryItem {
  id: string;
  location: string;
  keyword: string;
  timestamp: number;
  continentCode?: string;
  countryCode?: string;
  stateCode?: string;
  cityName?: string;
}

export function SearchForm({
  onSearch,
  isLoading,
  disabled = false,
  disabledMessage,
  showRecentSearches = false,
}: SearchFormProps) {
  const [selectedContinent, setSelectedContinent] = useState("");
  const [selectedCountryCode, setSelectedCountryCode] = useState("");
  const [selectedStateCode, setSelectedStateCode] = useState("");
  const [selectedCityName, setSelectedCityName] = useState("");
  const [keyword, setKeyword] = useState("");
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem("search_history");
    if (saved) {
      try {
        setHistory(JSON.parse(saved));
      } catch (error) {
        console.error("Failed to parse history", error);
      }
    }
  }, []);

  const countries = useMemo<ICountry[]>(() => {
    let all = Country.getAllCountries();
    if (selectedContinent) {
      all = all.filter(
        (country) =>
          COUNTRY_CONTINENT_MAP[country.isoCode] === selectedContinent,
      );
    }
    return all;
  }, [selectedContinent]);

  const states = useMemo<IState[]>(() => {
    if (!selectedCountryCode) return [];
    return State.getStatesOfCountry(selectedCountryCode);
  }, [selectedCountryCode]);

  const cities = useMemo<ICity[]>(() => {
    if (!selectedCountryCode) return [];
    if (selectedStateCode) {
      return (
        City.getCitiesOfState(selectedCountryCode, selectedStateCode) || []
      );
    }
    return City.getCitiesOfCountry(selectedCountryCode) || [];
  }, [selectedCountryCode, selectedStateCode]);

  const saveToHistory = (locationLabel: string, searchKeyword: string) => {
    const newItem: SearchHistoryItem = {
      id: Date.now().toString(),
      location: locationLabel,
      keyword: searchKeyword,
      timestamp: Date.now(),
      continentCode: selectedContinent,
      countryCode: selectedCountryCode,
      stateCode: selectedStateCode,
      cityName: selectedCityName,
    };

    const newHistory = [
      newItem,
      ...history.filter(
        (item) =>
          item.location !== locationLabel || item.keyword !== searchKeyword,
      ),
    ].slice(0, 5);
    setHistory(newHistory);
    localStorage.setItem("search_history", JSON.stringify(newHistory));
  };

  const deleteHistoryItem = (event: MouseEvent, id: string) => {
    event.stopPropagation();
    const newHistory = history.filter((item) => item.id !== id);
    setHistory(newHistory);
    localStorage.setItem("search_history", JSON.stringify(newHistory));
  };


  const buildLocationPayload = () => {
    if (!selectedCountryCode || !keyword.trim()) return null;

    const country = countries.find(
      (item) => item.isoCode === selectedCountryCode,
    );
    const actualCountry =
      country ||
      Country.getAllCountries().find(
        (item) => item.isoCode === selectedCountryCode,
      );
    const state = states.find((item) => item.isoCode === selectedStateCode);

    let location = "";
    let displayLocation = "";

    if (selectedCityName) {
      const parts = [selectedCityName, state?.name, actualCountry?.name].filter(
        Boolean,
      );
      location = parts.join(", ");
      displayLocation = [selectedCityName, actualCountry?.isoCode]
        .filter(Boolean)
        .join(", ");
    } else if (selectedStateCode) {
      location = `${state?.name}, ${actualCountry?.name}`;
      displayLocation = `${state?.name}, ${actualCountry?.isoCode}`;
    } else {
      location = `${actualCountry?.name}`;
      displayLocation = `${actualCountry?.name}`;
    }

    const options: SearchFormSearchOptions = {
      geoContext: {
        countryCode: selectedCountryCode,
        stateCode: selectedStateCode || undefined,
        cityName: selectedCityName || undefined,
      },
    };

    return { location, displayLocation, options };
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const payload = buildLocationPayload();
    if (!payload) return;

    onSearch(payload.location, keyword, payload.options);
    saveToHistory(payload.displayLocation, keyword);
  };

  const handleHistoryClick = (item: SearchHistoryItem) => {
    if (disabled) return;
    if (item.continentCode) setSelectedContinent(item.continentCode);
    setSelectedCountryCode(item.countryCode || "");
    setSelectedStateCode(item.stateCode || "");
    setSelectedCityName(item.cityName || "");

    setKeyword(item.keyword);

    const country = Country.getAllCountries().find(
      (entry) => entry.isoCode === item.countryCode,
    );
    const state = item.stateCode
      ? State.getStatesOfCountry(item.countryCode!)?.find(
          (entry) => entry.isoCode === item.stateCode,
        )
      : null;

    let location = "";
    if (item.cityName)
      location = [item.cityName, state?.name, country?.name]
        .filter(Boolean)
        .join(", ");
    else if (item.stateCode) location = `${state?.name}, ${country?.name}`;
    else location = `${country?.name}`;

    onSearch(location, item.keyword, {
      geoContext: {
        countryCode: item.countryCode || "",
        stateCode: item.stateCode || undefined,
        cityName: item.cityName || undefined,
      },
    });
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-3">
      <form onSubmit={handleSubmit} className="relative z-10">
        <div className="surface-card flex flex-col gap-3 p-3 md:flex-row md:flex-wrap md:items-end md:p-4">
          <div className="relative min-w-[120px] w-full md:w-auto">
            <select
              value={selectedContinent}
              onChange={(event) => {
                setSelectedContinent(event.target.value);
                setSelectedCountryCode("");
                setSelectedStateCode("");
                setSelectedCityName("");
              }}
              aria-label="Continent"
              className="themed-native-select select-field"
            >
              <option value="">All</option>
              {CONTINENTS.map((continent) => (
                <option key={continent.code} value={continent.code}>
                  {continent.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative min-w-[150px] flex-1 w-full">
            <select
              value={selectedCountryCode}
              onChange={(event) => {
                setSelectedCountryCode(event.target.value);
                setSelectedStateCode("");
                setSelectedCityName("");
              }}
              aria-label="Country"
              className="themed-native-select select-field"
              required
            >
              <option value="">Select country</option>
              {countries.map((country) => (
                <option key={country.isoCode} value={country.isoCode}>
                  {country.name} {country.flag}
                </option>
              ))}
            </select>
          </div>

          <div className="relative min-w-[150px] flex-1 w-full">
            <select
              value={selectedStateCode}
              onChange={(event) => {
                setSelectedStateCode(event.target.value);
                setSelectedCityName("");
              }}
              aria-label="Region"
              className="themed-native-select select-field"
              disabled={!selectedCountryCode || states.length === 0}
            >
              <option value="">Select region</option>
              {states.map((state) => (
                <option key={state.isoCode} value={state.isoCode}>
                  {state.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative min-w-[150px] flex-1 w-full">
            <select
              value={selectedCityName}
              onChange={(event) => setSelectedCityName(event.target.value)}
              aria-label="City"
              className="themed-native-select select-field"
              disabled={!selectedCountryCode || cities.length === 0}
            >
              <option value="">
                {selectedStateCode ? "Select city" : "Select city"}
              </option>
              {cities.map((city) => (
                <option key={`${city.name}-${city.latitude}`} value={city.name}>
                  {city.name}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden h-11 w-px self-center bg-border md:block" />

          <div className="relative min-w-[220px] flex-1 w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Which industry do you want to search?"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              className="input-field h-11 !pl-11 pr-3"
              required
            />
          </div>


          <button
            type="submit"
            disabled={isLoading || disabled}
            className={cn(
              "btn-primary min-w-[132px]",
              (isLoading || disabled) && "cursor-not-allowed opacity-80",
            )}
          >
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <>
                <Search className="mr-2 h-4 w-4" />
                <span>Search</span>
              </>
            )}
          </button>
        </div>
      </form>

      {disabledMessage ? (
        <div className="rounded-btn border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-200">
          {disabledMessage}
        </div>
      ) : null}

      {showRecentSearches && history.length > 0 ? (
        <div
          role="list"
          className="animate-in fade-in slide-in-from-top-2 flex flex-wrap items-center justify-center gap-2 md:justify-start"
        >
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <History className="h-3 w-3" /> Recent searches:
          </span>
          {history.map((item) => (
            <div
              key={item.id}
              role="listitem"
              className={cn(
                "group flex items-center gap-1 rounded-btn border border-border bg-background p-1 text-xs text-foreground shadow-sm transition-all",
                disabled
                  ? "opacity-50"
                  : "hover:-translate-y-0.5 hover:shadow-xl",
              )}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleHistoryClick(item)}
                className="rounded-btn px-2 py-1 text-left transition-colors hover:bg-muted/60 focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:cursor-not-allowed"
                aria-label={`Re-run ${item.keyword} for ${item.location}`}
              >
                {item.location} <span className="text-muted-foreground">•</span>{" "}
                {item.keyword}
              </button>
              <button
                type="button"
                onClick={(event) => deleteHistoryItem(event, item.id)}
                className="rounded-full p-1 text-muted-foreground transition-colors hover:text-red-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                aria-label={`Delete ${item.keyword} for ${item.location}`}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

