mod backup;

use tauri::Manager;
use tauri_plugin_sql::{Builder as SqlBuilder, Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // The schema lives in one SQL file so tests and the app use exactly the same migration.
    let migrations = vec![Migration {
        version: 1,
        description: "initial schema",
        sql: include_str!("../migrations/0001_initial.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 2,
        description: "stable same-day book numbering",
        sql: include_str!("../migrations/0002_year_number_tiebreak.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 3,
        description: "tag colors",
        sql: include_str!("../migrations/0003_tag_colors.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 4,
        description: "plain people and origin tags",
        sql: include_str!("../migrations/0004_plain_people_and_origin_tags.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 5,
        description: "bracket match winners",
        sql: include_str!("../migrations/0005_bracket_match_winners.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 6,
        description: "series authors and statuses",
        sql: include_str!("../migrations/0006_series_authors_and_statuses.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 7,
        description: "end stuck reads",
        sql: include_str!("../migrations/0007_end_stuck_reads.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 8,
        description: "goal filters and dates",
        sql: include_str!("../migrations/0008_goal_filters_and_dates.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 9,
        description: "book places",
        sql: include_str!("../migrations/0009_book_places.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 10,
        description: "pdf journal import",
        sql: include_str!("../migrations/0010_pdf_journal_import.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 11,
        description: "challenges",
        sql: include_str!("../migrations/0011_challenges.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 12,
        description: "challenge layout",
        sql: include_str!("../migrations/0012_challenge_layout.sql"),
        kind: MigrationKind::Up,
    }, Migration {
        version: 13,
        description: "bingo",
        sql: include_str!("../migrations/0013_bingo.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 14,
        description: "goal home and challenges",
        sql: include_str!("../migrations/0014_goal_home_and_challenges.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 15,
        description: "prompt randomizer",
        sql: include_str!("../migrations/0015_randomizer.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 16,
        description: "word builder challenges",
        sql: include_str!("../migrations/0016_word_builder.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 17,
        description: "us map challenges",
        sql: include_str!("../migrations/0017_us_map.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 18,
        description: "locations",
        sql: include_str!("../migrations/0018_locations.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 19,
        description: "time periods",
        sql: include_str!("../migrations/0019_time_periods.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 20,
        description: "challenge description",
        sql: include_str!("../migrations/0020_challenge_description.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 21,
        description: "prompt notes",
        sql: include_str!("../migrations/0021_prompt_notes.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 22,
        description: "solo and dual narration, once",
        sql: include_str!("../migrations/0022_narration_style_once.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 23,
        description: "quotes and owned copies",
        sql: include_str!("../migrations/0023_quotes_owned.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 24,
        description: "series needs-a-change flag",
        sql: include_str!("../migrations/0024_series_flag.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 25,
        description: "mood, pace, content warnings, stopped reason, recommended by",
        sql: include_str!("../migrations/0025_mood_pace_warnings.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 26,
        description: "reading orders",
        sql: include_str!("../migrations/0026_reading_orders.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 27,
        description: "placeholder reads for Up Next books",
        sql: include_str!("../migrations/0027_planned_reads.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 28,
        description: "permanent placeholder covers",
        sql: include_str!("../migrations/0028_placeholder_permanent.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 29,
        description: "narrator accents like tags, and Audible page links",
        sql: include_str!("../migrations/0029_audible_links_and_accents.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 30,
        description: "Audible author links are searches",
        sql: include_str!("../migrations/0030_audible_author_search.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 31,
        description: "usual audiobook length on a book",
        sql: include_str!("../migrations/0031_book_audio_length.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 32,
        description: "colors for existing accents",
        sql: include_str!("../migrations/0032_accent_colors.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 33,
        description: "map challenges: regions, bonus places and limited challenges",
        sql: include_str!("../migrations/0033_map_challenges.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 34,
        description: "limited challenges, optional and bonus prompts, bingo goals",
        sql: include_str!("../migrations/0034_limited_challenges.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 35,
        description: "new random colors for challenges",
        sql: include_str!("../migrations/0035_random_challenge_colors.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 36,
        description: "random colors for tags without one",
        sql: include_str!("../migrations/0036_tag_colors.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 37,
        description: "quotes can name a character",
        sql: include_str!("../migrations/0037_quote_character.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 38,
        description: "challenges can have a date window",
        sql: include_str!("../migrations/0038_challenge_window.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 39,
        description: "pyramid challenges",
        sql: include_str!("../migrations/0039_pyramid.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 40,
        description: "challenge categories",
        sql: include_str!("../migrations/0040_challenge_categories.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 41,
        description: "challenge logos",
        sql: include_str!("../migrations/0041_challenge_logos.sql"),
        kind: MigrationKind::Up,
    },
    Migration {
        version: 42,
        description: "pov character",
        sql: include_str!("../migrations/0042_pov_character.sql"),
        kind: MigrationKind::Up,
    }];

    let context = tauri::generate_context!();

    // Before the database is upgraded, keep a copy of it (see backup.rs).
    let latest = migrations.iter().map(|m| m.version).max().unwrap_or(0) as u32;
    if let Some(dir) = backup::config_dir(&context.config().identifier) {
        if let Err(e) = backup::backup_before_upgrade(&dir, "book-journal.db", latest, &backup::now_stamp()) {
            eprintln!("Could not back up the database before upgrading: {e}");
        }
    }

    tauri::Builder::default()
        // Only one copy of the app runs. Opening a bookjournal:// link (from the browser extension) while it is already open
        // brings that window forward, and the deep-link plugin hands the link to it.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Receives bookjournal:// links (see src/clip).
        .plugin(tauri_plugin_deep_link::init())
        // Lets the app download a picture from a web address (the browser itself would be blocked by the other site).
        .plugin(tauri_plugin_http::init())
        // Lets the app ask where to save a backup or export, and write the file.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // Looks for a newer version of the app (see the update notice in the app) and restarts after installing it.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            SqlBuilder::default()
                .add_migrations("sqlite:book-journal.db", migrations)
                .build(),
        )
        .setup(|app| {
            // Makes sure Windows knows bookjournal:// opens this app (the installer does it too; this also covers a copy that was not installed).
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = app.deep_link().register_all();
            }
            let _ = app;
            Ok(())
        })
        .run(context)
        .expect("error while running the Book Journal app");
}
