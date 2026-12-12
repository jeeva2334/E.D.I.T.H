const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withStringsXml,
} = require('expo/config-plugins');

const LIGHT_COLORS = {
  edith_widget_bg: '#EFF4F2',
  edith_widget_surface: '#FFFFFF',
  edith_widget_surface_elevated: '#F6FAF8',
  edith_widget_accent_surface: '#E1EFEA',
  edith_widget_border: '#DFEAE5',
  edith_widget_border_strong: '#C9D8D3',
  edith_widget_primary: '#0C6F63',
  edith_widget_primary_text: '#0C6F63',
  edith_widget_on_primary: '#FFFFFF',
  edith_widget_orb_start: '#0C6F63',
  edith_widget_orb_end: '#6BB8A8',
  edith_widget_text: '#171C1B',
  edith_widget_text_strong: '#111615',
  edith_widget_text_secondary: '#5C6764',
  edith_widget_text_muted: '#63716D',
  edith_widget_track: '#D7E5E0',
};

const DARK_COLORS = {
  edith_widget_bg: '#0D1211',
  edith_widget_surface: '#161E1C',
  edith_widget_surface_elevated: '#1C2623',
  edith_widget_accent_surface: '#16332C',
  edith_widget_border: '#25332E',
  edith_widget_border_strong: '#33453F',
  edith_widget_primary: '#0E8373',
  edith_widget_primary_text: '#38CBB6',
  edith_widget_on_primary: '#FFFFFF',
  edith_widget_orb_start: '#2CC2AC',
  edith_widget_orb_end: '#8CE6D7',
  edith_widget_text: '#F0F5F3',
  edith_widget_text_strong: '#FFFFFF',
  edith_widget_text_secondary: '#A4B2AE',
  edith_widget_text_muted: '#93A39E',
  edith_widget_track: '#283732',
};

const WIDGET_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@color/edith_widget_bg" />
    <corners android:radius="26dp" />
    <stroke android:width="1dp" android:color="@color/edith_widget_border" />
</shape>
`;

const WIDGET_PILL_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@color/edith_widget_surface" />
    <corners android:radius="20dp" />
    <stroke android:width="1dp" android:color="@color/edith_widget_border" />
</shape>
`;

const WIDGET_CARD_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@color/edith_widget_surface" />
    <corners android:radius="18dp" />
    <stroke android:width="1dp" android:color="@color/edith_widget_border" />
</shape>
`;

const WIDGET_CHIP_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <solid android:color="@color/edith_widget_accent_surface" />
    <corners android:radius="14dp" />
    <stroke android:width="1dp" android:color="@color/edith_widget_border_strong" />
</shape>
`;

const WIDGET_MIC_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="oval">
    <solid android:color="@color/edith_widget_primary" />
</shape>
`;

const WIDGET_ORB_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="oval">
    <gradient
        android:angle="135"
        android:endColor="@color/edith_widget_orb_end"
        android:startColor="@color/edith_widget_orb_start"
        android:type="linear" />
</shape>
`;

const WIDGET_PROGRESS_XML = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:id="@android:id/background">
        <shape android:shape="rectangle">
            <corners android:radius="6dp" />
            <solid android:color="@color/edith_widget_track" />
        </shape>
    </item>
    <item android:id="@android:id/progress">
        <clip>
            <shape android:shape="rectangle">
                <corners android:radius="6dp" />
                <solid android:color="@color/edith_widget_primary" />
            </shape>
        </clip>
    </item>
</layer-list>
`;

const IC_EDITH_MIC_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="20dp"
    android:height="20dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M12,2a3,3 0,0 0,-3 3v7a3,3 0,0 0,6 0V5a3,3 0,0 0,-3 -3Z"
        android:strokeColor="#FFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
    <path
        android:fillColor="#00000000"
        android:pathData="M19,10v2a7,7 0,0 1,-14 0v-2"
        android:strokeColor="#FFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
    <path
        android:fillColor="#00000000"
        android:pathData="M12,19v3"
        android:strokeColor="#FFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
</vector>
`;

const IC_EDITH_REFRESH_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M3,12a9,9 0,0 1,9 -9a9.75,9.75 0,0 1,6.74 2.74L21,8"
        android:strokeColor="@color/edith_widget_primary_text"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
    <path
        android:fillColor="#00000000"
        android:pathData="M21,3v5h-5"
        android:strokeColor="@color/edith_widget_primary_text"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
    <path
        android:fillColor="#00000000"
        android:pathData="M21,12a9,9 0,0 1,-9 9a9.75,9.75 0,0 1,-6.74 -2.74L3,16"
        android:strokeColor="@color/edith_widget_primary_text"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
    <path
        android:fillColor="#00000000"
        android:pathData="M8,16H3v5"
        android:strokeColor="@color/edith_widget_primary_text"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
</vector>
`;

const IC_EDITH_CHAT_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M21,15a2,2 0,0 1,-2 2H7l-4,4V5a2,2 0,0 1,2 -2h14a2,2 0,0 1,2 2z"
        android:strokeColor="@color/edith_widget_primary_text"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"
        android:strokeWidth="2" />
</vector>
`;

const WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/edith_widget_bg"
    android:gravity="center_vertical"
    android:orientation="vertical"
    android:paddingLeft="12dp"
    android:paddingTop="10dp"
    android:paddingRight="12dp"
    android:paddingBottom="10dp">

    <LinearLayout
        android:id="@+id/widget_top_bar"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <FrameLayout
            android:id="@+id/widget_orb_button"
            android:layout_width="34dp"
            android:layout_height="34dp"
            android:background="@drawable/edith_widget_orb_bg">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:gravity="center"
                android:text="E"
                android:textColor="@color/edith_widget_on_primary"
                android:textSize="15sp"
                android:textStyle="bold" />
        </FrameLayout>

        <LinearLayout
            android:id="@+id/widget_ask_pill"
            android:layout_width="0dp"
            android:layout_height="40dp"
            android:layout_marginStart="10dp"
            android:layout_marginEnd="10dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingLeft="14dp"
            android:paddingRight="12dp">

            <TextView
                android:id="@+id/widget_ask_text"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="Ask E.D.I.T.H..."
                android:textColor="@color/edith_widget_text_secondary"
                android:textSize="14sp" />

            <TextView
                android:id="@+id/widget_compact_badge"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginStart="6dp"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="OPEN"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="10sp"
                android:textStyle="bold" />
        </LinearLayout>

        <ImageButton
            android:id="@+id/widget_mic_button"
            android:layout_width="40dp"
            android:layout_height="40dp"
            android:background="@drawable/edith_widget_mic_bg"
            android:contentDescription="Voice assistant"
            android:padding="10dp"
            android:scaleType="centerInside"
            android:src="@drawable/ic_edith_mic" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/widget_expanded_section"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:orientation="vertical"
        android:visibility="gone">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingLeft="4dp"
            android:paddingRight="4dp">

            <TextView
                android:id="@+id/widget_model_status"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="Model: Tap to load"
                android:textColor="@color/edith_widget_text"
                android:textSize="12sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_ram_status"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginStart="8dp"
                android:text="RAM --"
                android:textColor="@color/edith_widget_text_muted"
                android:textSize="11sp" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="8dp"
            android:orientation="horizontal">

            <TextView
                android:id="@+id/widget_action_new_chat"
                android:layout_width="0dp"
                android:layout_height="30dp"
                android:layout_weight="1"
                android:background="@drawable/edith_widget_chip"
                android:gravity="center"
                android:maxLines="1"
                android:text="New Chat"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_action_voice"
                android:layout_width="0dp"
                android:layout_height="30dp"
                android:layout_marginStart="6dp"
                android:layout_weight="1"
                android:background="@drawable/edith_widget_chip"
                android:gravity="center"
                android:maxLines="1"
                android:text="Voice"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_action_tools"
                android:layout_width="0dp"
                android:layout_height="30dp"
                android:layout_marginStart="6dp"
                android:layout_weight="1"
                android:background="@drawable/edith_widget_chip"
                android:gravity="center"
                android:maxLines="1"
                android:text="Tools"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_action_settings"
                android:layout_width="0dp"
                android:layout_height="30dp"
                android:layout_marginStart="6dp"
                android:layout_weight="1"
                android:background="@drawable/edith_widget_chip"
                android:gravity="center"
                android:maxLines="1"
                android:text="Settings"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />
        </LinearLayout>
    </LinearLayout>
</LinearLayout>
`;

const COMPACT_WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/compact_widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/edith_widget_bg"
    android:gravity="center"
    android:orientation="vertical"
    android:padding="12dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <FrameLayout
            android:id="@+id/compact_orb_button"
            android:layout_width="32dp"
            android:layout_height="32dp"
            android:background="@drawable/edith_widget_orb_bg">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:gravity="center"
                android:text="E"
                android:textColor="@color/edith_widget_on_primary"
                android:textSize="14sp"
                android:textStyle="bold" />
        </FrameLayout>

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:orientation="vertical">

            <TextView
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:maxLines="1"
                android:text="E.D.I.T.H"
                android:textColor="@color/edith_widget_text_strong"
                android:textSize="12sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/compact_status_text"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="Ready"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="10.5sp"
                android:textStyle="bold" />
        </LinearLayout>
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_marginTop="10dp"
        android:layout_weight="1"
        android:gravity="center"
        android:orientation="horizontal">

        <LinearLayout
            android:id="@+id/compact_chat_button"
            android:layout_width="0dp"
            android:layout_height="40dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:orientation="horizontal"
            android:paddingLeft="8dp"
            android:paddingRight="8dp">

            <ImageView
                android:layout_width="15dp"
                android:layout_height="15dp"
                android:contentDescription="Chat"
                android:src="@drawable/ic_edith_chat" />

            <TextView
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginStart="5dp"
                android:maxLines="1"
                android:text="Ask"
                android:textColor="@color/edith_widget_text"
                android:textSize="12sp"
                android:textStyle="bold" />
        </LinearLayout>

        <ImageButton
            android:id="@+id/compact_mic_button"
            android:layout_width="40dp"
            android:layout_height="40dp"
            android:layout_marginStart="8dp"
            android:background="@drawable/edith_widget_mic_bg"
            android:contentDescription="Voice"
            android:padding="10dp"
            android:scaleType="centerInside"
            android:src="@drawable/ic_edith_mic" />
    </LinearLayout>
</LinearLayout>
`;

const STATUS_WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/status_widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/edith_widget_bg"
    android:orientation="vertical"
    android:padding="14dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <FrameLayout
            android:layout_width="28dp"
            android:layout_height="28dp"
            android:background="@drawable/edith_widget_orb_bg">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:gravity="center"
                android:text="E"
                android:textColor="@color/edith_widget_on_primary"
                android:textSize="13sp"
                android:textStyle="bold" />
        </FrameLayout>

        <TextView
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:maxLines="1"
            android:text="E.D.I.T.H System"
            android:textColor="@color/edith_widget_text_strong"
            android:textSize="13.5sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/status_backend_badge"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:background="@drawable/edith_widget_chip"
            android:paddingLeft="8dp"
            android:paddingTop="3dp"
            android:paddingRight="8dp"
            android:paddingBottom="3dp"
            android:text="OFFLOADED"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="10sp"
            android:textStyle="bold" />

        <ImageButton
            android:id="@+id/status_refresh_button"
            android:layout_width="28dp"
            android:layout_height="28dp"
            android:layout_marginStart="6dp"
            android:background="@drawable/edith_widget_pill"
            android:contentDescription="Refresh stats"
            android:padding="6dp"
            android:scaleType="centerInside"
            android:src="@drawable/ic_edith_refresh" />
    </LinearLayout>

    <LinearLayout
        android:id="@+id/status_model_card"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:background="@drawable/edith_widget_card"
        android:orientation="vertical"
        android:padding="10dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <TextView
                android:id="@+id/status_model_name"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="No model loaded"
                android:textColor="@color/edith_widget_text"
                android:textSize="12.5sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/status_tts_text"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginStart="8dp"
                android:text="TTS Idle"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="8dp"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <TextView
                android:id="@+id/status_ram_label"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:maxLines="1"
                android:text="RAM --"
                android:textColor="@color/edith_widget_text_secondary"
                android:textSize="11sp" />

            <TextView
                android:id="@+id/status_ram_pct"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:text="--%"
                android:textColor="@color/edith_widget_primary_text"
                android:textSize="11sp"
                android:textStyle="bold" />
        </LinearLayout>

        <ProgressBar
            android:id="@+id/status_ram_progress"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="6dp"
            android:layout_marginTop="5dp"
            android:max="100"
            android:progress="0"
            android:progressDrawable="@drawable/edith_widget_progress" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="8dp"
        android:orientation="horizontal">

        <TextView
            android:id="@+id/status_btn_models"
            android:layout_width="0dp"
            android:layout_height="28dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_chip"
            android:gravity="center"
            android:maxLines="1"
            android:text="Models"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="11sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/status_btn_voice"
            android:layout_width="0dp"
            android:layout_height="28dp"
            android:layout_marginStart="6dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_chip"
            android:gravity="center"
            android:maxLines="1"
            android:text="Voice"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="11sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/status_btn_settings"
            android:layout_width="0dp"
            android:layout_height="28dp"
            android:layout_marginStart="6dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_chip"
            android:gravity="center"
            android:maxLines="1"
            android:text="Settings"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="11sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`;

const ACTIONS_WIDGET_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/actions_widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/edith_widget_bg"
    android:orientation="vertical"
    android:padding="14dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <FrameLayout
            android:layout_width="26dp"
            android:layout_height="26dp"
            android:background="@drawable/edith_widget_orb_bg">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:gravity="center"
                android:text="E"
                android:textColor="@color/edith_widget_on_primary"
                android:textSize="12sp"
                android:textStyle="bold" />
        </FrameLayout>

        <TextView
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:maxLines="1"
            android:text="E.D.I.T.H Quick Actions"
            android:textColor="@color/edith_widget_text_strong"
            android:textSize="13sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/actions_voice_badge"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="Voice F1"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="11sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_marginTop="10dp"
        android:layout_weight="1"
        android:orientation="horizontal">

        <TextView
            android:id="@+id/actions_btn_chat"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:maxLines="1"
            android:text="Ask Chat"
            android:textColor="@color/edith_widget_text"
            android:textSize="12sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/actions_btn_voice"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_chip"
            android:gravity="center"
            android:maxLines="1"
            android:text="Speak"
            android:textColor="@color/edith_widget_primary_text"
            android:textSize="12sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/actions_btn_new"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:maxLines="1"
            android:text="New Chat"
            android:textColor="@color/edith_widget_text"
            android:textSize="12sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_marginTop="8dp"
        android:layout_weight="1"
        android:orientation="horizontal">

        <TextView
            android:id="@+id/actions_btn_tools"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:maxLines="1"
            android:text="Tools"
            android:textColor="@color/edith_widget_text"
            android:textSize="12sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/actions_btn_mcp"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:maxLines="1"
            android:text="MCP"
            android:textColor="@color/edith_widget_text"
            android:textSize="12sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/actions_btn_voices"
            android:layout_width="0dp"
            android:layout_height="match_parent"
            android:layout_marginStart="8dp"
            android:layout_weight="1"
            android:background="@drawable/edith_widget_pill"
            android:gravity="center"
            android:maxLines="1"
            android:text="Voices"
            android:textColor="@color/edith_widget_text"
            android:textSize="12sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`;

const WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/edith_widget_description"
    android:initialLayout="@layout/edith_widget"
    android:minWidth="250dp"
    android:minHeight="56dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="56dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`;

const COMPACT_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/edith_compact_widget_description"
    android:initialLayout="@layout/edith_compact_widget"
    android:minWidth="120dp"
    android:minHeight="96dp"
    android:minResizeWidth="110dp"
    android:minResizeHeight="84dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="2"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`;

const STATUS_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/edith_status_widget_description"
    android:initialLayout="@layout/edith_status_widget"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="104dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`;

const ACTIONS_WIDGET_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/edith_actions_widget_description"
    android:initialLayout="@layout/edith_actions_widget"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="96dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`;

const WIDGET_PROVIDER_KT = `package {{PACKAGE_NAME}}

import android.app.ActivityManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import kotlin.math.roundToInt

data class EdithWidgetState(
    val modelName: String,
    val isReady: Boolean,
    val isLoading: Boolean,
    val usingGpu: Boolean,
    val isTtsReady: Boolean,
    val selectedVoice: String
)

data class RamSnapshot(
    val usedGb: Double,
    val totalGb: Double,
    val percent: Int
)

class EdithHomeWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
            updateAppWidget(context, appWidgetManager, appWidgetId, options)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        updateAppWidget(context, appWidgetManager, appWidgetId, newOptions)
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    }

    companion object {
        private const val PREFS_NAME = "edith_widget_prefs"
        private const val KEY_MODEL_NAME = "model_name"
        private const val KEY_IS_READY = "is_ready"
        private const val KEY_IS_LOADING = "is_loading"
        private const val KEY_USING_GPU = "using_gpu"
        private const val KEY_TTS_READY = "tts_ready"
        private const val KEY_SELECTED_VOICE = "selected_voice"

        fun loadState(context: Context): EdithWidgetState {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return EdithWidgetState(
                modelName = prefs.getString(KEY_MODEL_NAME, "")?.trim().orEmpty(),
                isReady = prefs.getBoolean(KEY_IS_READY, false),
                isLoading = prefs.getBoolean(KEY_IS_LOADING, false),
                usingGpu = prefs.getBoolean(KEY_USING_GPU, false),
                isTtsReady = prefs.getBoolean(KEY_TTS_READY, false),
                selectedVoice = prefs.getString(KEY_SELECTED_VOICE, "F1")?.trim().orEmpty().ifEmpty { "F1" }
            )
        }

        fun saveState(
            context: Context,
            modelName: String?,
            isReady: Boolean,
            isLoading: Boolean,
            usingGpu: Boolean,
            isTtsReady: Boolean,
            selectedVoice: String?
        ) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_MODEL_NAME, modelName ?: "")
                .putBoolean(KEY_IS_READY, isReady)
                .putBoolean(KEY_IS_LOADING, isLoading)
                .putBoolean(KEY_USING_GPU, usingGpu)
                .putBoolean(KEY_TTS_READY, isTtsReady)
                .putString(KEY_SELECTED_VOICE, selectedVoice ?: "F1")
                .apply()

            refreshAll(context)
        }

        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)

            val homeIds = manager.getAppWidgetIds(
                ComponentName(context, EdithHomeWidgetProvider::class.java)
            )
            for (id in homeIds) {
                updateAppWidget(context, manager, id, manager.getAppWidgetOptions(id))
            }

            EdithCompactWidgetProvider.refreshAll(context, manager)
            EdithStatusWidgetProvider.refreshAll(context, manager)
            EdithActionsWidgetProvider.refreshAll(context, manager)
        }

        fun createLaunchIntent(
            context: Context,
            action: String,
            requestCode: Int
        ): PendingIntent {
            val intent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("edith://?widgetAction=$action"),
                context,
                MainActivity::class.java
            ).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        fun readRamSnapshot(context: Context): RamSnapshot? {
            return try {
                val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val memInfo = ActivityManager.MemoryInfo()
                am.getMemoryInfo(memInfo)
                val totalGb = memInfo.totalMem.toDouble() / (1024.0 * 1024.0 * 1024.0)
                val availGb = memInfo.availMem.toDouble() / (1024.0 * 1024.0 * 1024.0)
                val usedGb = (totalGb - availGb).coerceAtLeast(0.0)
                val pct = if (totalGb > 0.0) ((usedGb / totalGb) * 100.0).roundToInt().coerceIn(0, 100) else 0
                RamSnapshot(
                    usedGb = (usedGb * 10.0).roundToInt() / 10.0,
                    totalGb = (totalGb * 10.0).roundToInt() / 10.0,
                    percent = pct
                )
            } catch (_: Exception) {
                null
            }
        }

        fun formatRamSummary(context: Context): String {
            val ram = readRamSnapshot(context) ?: return "RAM --"
            return "RAM \${ram.usedGb}/\${ram.totalGb}G"
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int,
            options: Bundle?
        ) {
            val state = loadState(context)
            val minHeightDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) ?: 56
            val isExpanded = minHeightDp >= 104

            val views = RemoteViews(context.packageName, R.layout.edith_widget)
            views.setViewVisibility(
                R.id.widget_expanded_section,
                if (isExpanded) View.VISIBLE else View.GONE
            )

            val compactBadge = when {
                state.isLoading -> "LOADING"
                state.isReady && state.usingGpu -> "GPU"
                state.isReady -> "CPU"
                else -> "OPEN"
            }
            views.setTextViewText(R.id.widget_compact_badge, compactBadge)

            val modelLine = when {
                state.isLoading && state.modelName.isNotEmpty() -> "Loading \${state.modelName}..."
                state.isLoading -> "Loading model..."
                state.isReady && state.modelName.isNotEmpty() ->
                    "\${state.modelName} • \${if (state.usingGpu) "GPU" else "CPU"}"
                state.modelName.isNotEmpty() -> "\${state.modelName} (offloaded)"
                else -> "No model loaded • Tap Settings"
            }
            views.setTextViewText(R.id.widget_model_status, modelLine)
            views.setTextViewText(R.id.widget_ram_status, formatRamSummary(context))

            views.setOnClickPendingIntent(
                R.id.widget_orb_button,
                createLaunchIntent(context, "chat", 101)
            )
            views.setOnClickPendingIntent(
                R.id.widget_ask_pill,
                createLaunchIntent(context, "chat", 102)
            )
            views.setOnClickPendingIntent(
                R.id.widget_mic_button,
                createLaunchIntent(context, "voice", 103)
            )
            views.setOnClickPendingIntent(
                R.id.widget_action_new_chat,
                createLaunchIntent(context, "newChat", 104)
            )
            views.setOnClickPendingIntent(
                R.id.widget_action_voice,
                createLaunchIntent(context, "voice", 105)
            )
            views.setOnClickPendingIntent(
                R.id.widget_action_tools,
                createLaunchIntent(context, "tools", 106)
            )
            views.setOnClickPendingIntent(
                R.id.widget_action_settings,
                createLaunchIntent(context, "settings", 107)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;

const COMPACT_WIDGET_PROVIDER_KT = `package {{PACKAGE_NAME}}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews

class EdithCompactWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        fun refreshAll(context: Context, manager: AppWidgetManager = AppWidgetManager.getInstance(context)) {
            val ids = manager.getAppWidgetIds(ComponentName(context, EdithCompactWidgetProvider::class.java))
            for (id in ids) {
                updateAppWidget(context, manager, id)
            }
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val state = EdithHomeWidgetProvider.loadState(context)
            val views = RemoteViews(context.packageName, R.layout.edith_compact_widget)

            val statusLabel = when {
                state.isLoading -> "Loading..."
                state.isReady && state.usingGpu -> "Ready • GPU"
                state.isReady -> "Ready • CPU"
                state.modelName.isNotEmpty() -> "Offloaded"
                else -> "Tap to setup"
            }
            views.setTextViewText(R.id.compact_status_text, statusLabel)

            views.setOnClickPendingIntent(
                R.id.compact_orb_button,
                EdithHomeWidgetProvider.createLaunchIntent(context, "chat", 201)
            )
            views.setOnClickPendingIntent(
                R.id.compact_chat_button,
                EdithHomeWidgetProvider.createLaunchIntent(context, "chat", 202)
            )
            views.setOnClickPendingIntent(
                R.id.compact_mic_button,
                EdithHomeWidgetProvider.createLaunchIntent(context, "voice", 203)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;

const STATUS_WIDGET_PROVIDER_KT = `package {{PACKAGE_NAME}}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class EdithStatusWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH_STATUS) {
            refreshAll(context)
        }
    }

    companion object {
        private const val ACTION_REFRESH_STATUS = "com.edith.ai.ACTION_REFRESH_STATUS"

        fun refreshAll(context: Context, manager: AppWidgetManager = AppWidgetManager.getInstance(context)) {
            val ids = manager.getAppWidgetIds(ComponentName(context, EdithStatusWidgetProvider::class.java))
            for (id in ids) {
                updateAppWidget(context, manager, id)
            }
        }

        private fun createRefreshIntent(context: Context): PendingIntent {
            val intent = Intent(context, EdithStatusWidgetProvider::class.java).apply {
                action = ACTION_REFRESH_STATUS
            }
            return PendingIntent.getBroadcast(
                context,
                309,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val state = EdithHomeWidgetProvider.loadState(context)
            val ram = EdithHomeWidgetProvider.readRamSnapshot(context)
            val views = RemoteViews(context.packageName, R.layout.edith_status_widget)

            val backendBadge = when {
                state.isLoading -> "LOADING"
                state.isReady && state.usingGpu -> "GPU"
                state.isReady -> "CPU"
                state.modelName.isNotEmpty() -> "OFFLOADED"
                else -> "IDLE"
            }
            views.setTextViewText(R.id.status_backend_badge, backendBadge)

            val modelNameLine = when {
                state.isLoading && state.modelName.isNotEmpty() -> "Loading \${state.modelName}..."
                state.modelName.isNotEmpty() -> state.modelName
                else -> "No .gguf model selected"
            }
            views.setTextViewText(R.id.status_model_name, modelNameLine)
            views.setTextViewText(
                R.id.status_tts_text,
                if (state.isTtsReady) "TTS \${state.selectedVoice}" else "TTS Idle"
            )

            if (ram != null) {
                views.setTextViewText(R.id.status_ram_label, "Device RAM \${ram.usedGb} / \${ram.totalGb} GB")
                views.setTextViewText(R.id.status_ram_pct, "\${ram.percent}%")
                views.setProgressBar(R.id.status_ram_progress, 100, ram.percent, false)
            } else {
                views.setTextViewText(R.id.status_ram_label, "Device RAM --")
                views.setTextViewText(R.id.status_ram_pct, "--%")
                views.setProgressBar(R.id.status_ram_progress, 100, 0, false)
            }

            views.setOnClickPendingIntent(R.id.status_refresh_button, createRefreshIntent(context))
            views.setOnClickPendingIntent(
                R.id.status_model_card,
                EdithHomeWidgetProvider.createLaunchIntent(context, "modelSettings", 301)
            )
            views.setOnClickPendingIntent(
                R.id.status_btn_models,
                EdithHomeWidgetProvider.createLaunchIntent(context, "modelSettings", 302)
            )
            views.setOnClickPendingIntent(
                R.id.status_btn_voice,
                EdithHomeWidgetProvider.createLaunchIntent(context, "voice", 303)
            )
            views.setOnClickPendingIntent(
                R.id.status_btn_settings,
                EdithHomeWidgetProvider.createLaunchIntent(context, "settings", 304)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;

const ACTIONS_WIDGET_PROVIDER_KT = `package {{PACKAGE_NAME}}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews

class EdithActionsWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        fun refreshAll(context: Context, manager: AppWidgetManager = AppWidgetManager.getInstance(context)) {
            val ids = manager.getAppWidgetIds(ComponentName(context, EdithActionsWidgetProvider::class.java))
            for (id in ids) {
                updateAppWidget(context, manager, id)
            }
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val state = EdithHomeWidgetProvider.loadState(context)
            val views = RemoteViews(context.packageName, R.layout.edith_actions_widget)

            views.setTextViewText(R.id.actions_voice_badge, "Voice \${state.selectedVoice}")

            views.setOnClickPendingIntent(
                R.id.actions_btn_chat,
                EdithHomeWidgetProvider.createLaunchIntent(context, "chat", 401)
            )
            views.setOnClickPendingIntent(
                R.id.actions_btn_voice,
                EdithHomeWidgetProvider.createLaunchIntent(context, "voice", 402)
            )
            views.setOnClickPendingIntent(
                R.id.actions_btn_new,
                EdithHomeWidgetProvider.createLaunchIntent(context, "newChat", 403)
            )
            views.setOnClickPendingIntent(
                R.id.actions_btn_tools,
                EdithHomeWidgetProvider.createLaunchIntent(context, "tools", 404)
            )
            views.setOnClickPendingIntent(
                R.id.actions_btn_mcp,
                EdithHomeWidgetProvider.createLaunchIntent(context, "mcp", 405)
            )
            views.setOnClickPendingIntent(
                R.id.actions_btn_voices,
                EdithHomeWidgetProvider.createLaunchIntent(context, "customization", 406)
            )

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
`;

const HOME_WIDGET_MODULE_KT = `package {{PACKAGE_NAME}}

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class HomeWidgetModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HomeWidget"

    @ReactMethod
    fun updateWidgetState(
        modelName: String?,
        isModelReady: Boolean,
        isLoadingModel: Boolean,
        usingGpu: Boolean,
        isTtsReady: Boolean,
        selectedVoice: String?,
        promise: Promise
    ) {
        try {
            EdithHomeWidgetProvider.saveState(
                reactContext,
                modelName,
                isModelReady,
                isLoadingModel,
                usingGpu,
                isTtsReady,
                selectedVoice
            )
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("HOME_WIDGET_ERROR", e.message, e)
        }
    }
}
`;

const HOME_WIDGET_PACKAGE_KT = `package {{PACKAGE_NAME}}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class HomeWidgetPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext
    ): List<NativeModule> {
        return listOf(HomeWidgetModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
`;

function assignColorMap(modResults, colorMap) {
  let next = modResults;
  for (const [name, value] of Object.entries(colorMap)) {
    next = AndroidConfig.Colors.assignColorValue(next, { name, value });
  }
  return next;
}

/**
 * Expo config plugin to add themed EDITH Android home screen widgets (4 variants).
 */
function withHomeWidget(config) {
  config = withAndroidColors(config, (modConfig) => {
    modConfig.modResults = assignColorMap(modConfig.modResults, LIGHT_COLORS);
    return modConfig;
  });

  config = withAndroidColorsNight(config, (modConfig) => {
    modConfig.modResults = assignColorMap(modConfig.modResults, DARK_COLORS);
    return modConfig;
  });

  config = withStringsXml(config, (modConfig) => {
    const strings = modConfig.modResults.resources.string || [];
    const ensureString = (name, value) => {
      const existing = strings.find((s) => s.$?.name === name);
      if (existing) {
        existing._ = value;
      } else {
        strings.push({ $: { name }, _: value });
      }
    };
    ensureString('edith_widget_label', 'E.D.I.T.H Assistant');
    ensureString(
      'edith_widget_description',
      'Resizable Ask bar, voice launcher, model & RAM status, and shortcuts.',
    );
    ensureString('edith_compact_widget_label', 'E.D.I.T.H Voice & Chat');
    ensureString(
      'edith_compact_widget_description',
      'Compact 2x2 launcher with Ask chat, Voice mic, and model status.',
    );
    ensureString('edith_status_widget_label', 'E.D.I.T.H System & Model');
    ensureString(
      'edith_status_widget_description',
      'Live device RAM usage, active .gguf model, TTS status, and quick refresh.',
    );
    ensureString('edith_actions_widget_label', 'E.D.I.T.H Quick Actions');
    ensureString(
      'edith_actions_widget_description',
      'Quick launch grid for Ask Chat, Speak, New Chat, Tools, MCP, and Voices.',
    );
    modConfig.modResults.resources.string = strings;
    return modConfig;
  });

  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (!app) return modConfig;

    if (!Array.isArray(app.receiver)) {
      app.receiver = [];
    }

    const ensureWidgetReceiver = (name, label, resource, extraActions = []) => {
      const hasReceiver = app.receiver.some((r) => r.$?.['android:name'] === name);
      if (!hasReceiver) {
        const actions = [
          { $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } },
          ...extraActions.map((act) => ({ $: { 'android:name': act } })),
        ];
        app.receiver.push({
          $: {
            'android:name': name,
            'android:exported': 'true',
            'android:label': label,
          },
          'intent-filter': [{ action: actions }],
          'meta-data': [
            {
              $: {
                'android:name': 'android.appwidget.provider',
                'android:resource': resource,
              },
            },
          ],
        });
      }
    };

    ensureWidgetReceiver(
      '.EdithHomeWidgetProvider',
      '@string/edith_widget_label',
      '@xml/edith_widget_info',
    );
    ensureWidgetReceiver(
      '.EdithCompactWidgetProvider',
      '@string/edith_compact_widget_label',
      '@xml/edith_compact_widget_info',
    );
    ensureWidgetReceiver(
      '.EdithStatusWidgetProvider',
      '@string/edith_status_widget_label',
      '@xml/edith_status_widget_info',
      ['com.edith.ai.ACTION_REFRESH_STATUS'],
    );
    ensureWidgetReceiver(
      '.EdithActionsWidgetProvider',
      '@string/edith_actions_widget_label',
      '@xml/edith_actions_widget_info',
    );

    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      return modConfig;
    }
    let contents = modConfig.modResults.contents;
    if (!contents.includes('HomeWidgetPackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?)(\n\s*\})/,
        '$1\n          add(HomeWidgetPackage())$2',
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const platformRoot = modConfig.modRequest.platformProjectRoot;
      const packageName = modConfig.android?.package || 'com.edith.ai';
      const packageDir = path.join(
        platformRoot,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
      );
      const resDir = path.join(platformRoot, 'app', 'src', 'main', 'res');
      const drawableDir = path.join(resDir, 'drawable');
      const layoutDir = path.join(resDir, 'layout');
      const xmlDir = path.join(resDir, 'xml');

      fs.mkdirSync(packageDir, { recursive: true });
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.mkdirSync(layoutDir, { recursive: true });
      fs.mkdirSync(xmlDir, { recursive: true });

      fs.writeFileSync(path.join(drawableDir, 'edith_widget_bg.xml'), WIDGET_BG_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_pill.xml'), WIDGET_PILL_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_card.xml'), WIDGET_CARD_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_chip.xml'), WIDGET_CHIP_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_mic_bg.xml'), WIDGET_MIC_BG_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_orb_bg.xml'), WIDGET_ORB_BG_XML);
      fs.writeFileSync(path.join(drawableDir, 'edith_widget_progress.xml'), WIDGET_PROGRESS_XML);
      fs.writeFileSync(path.join(drawableDir, 'ic_edith_mic.xml'), IC_EDITH_MIC_XML);
      fs.writeFileSync(path.join(drawableDir, 'ic_edith_refresh.xml'), IC_EDITH_REFRESH_XML);
      fs.writeFileSync(path.join(drawableDir, 'ic_edith_chat.xml'), IC_EDITH_CHAT_XML);

      fs.writeFileSync(path.join(layoutDir, 'edith_widget.xml'), WIDGET_LAYOUT_XML);
      fs.writeFileSync(
        path.join(layoutDir, 'edith_compact_widget.xml'),
        COMPACT_WIDGET_LAYOUT_XML,
      );
      fs.writeFileSync(
        path.join(layoutDir, 'edith_status_widget.xml'),
        STATUS_WIDGET_LAYOUT_XML,
      );
      fs.writeFileSync(
        path.join(layoutDir, 'edith_actions_widget.xml'),
        ACTIONS_WIDGET_LAYOUT_XML,
      );

      fs.writeFileSync(path.join(xmlDir, 'edith_widget_info.xml'), WIDGET_INFO_XML);
      fs.writeFileSync(
        path.join(xmlDir, 'edith_compact_widget_info.xml'),
        COMPACT_WIDGET_INFO_XML,
      );
      fs.writeFileSync(
        path.join(xmlDir, 'edith_status_widget_info.xml'),
        STATUS_WIDGET_INFO_XML,
      );
      fs.writeFileSync(
        path.join(xmlDir, 'edith_actions_widget_info.xml'),
        ACTIONS_WIDGET_INFO_XML,
      );

      fs.writeFileSync(
        path.join(packageDir, 'EdithHomeWidgetProvider.kt'),
        WIDGET_PROVIDER_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'EdithCompactWidgetProvider.kt'),
        COMPACT_WIDGET_PROVIDER_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'EdithStatusWidgetProvider.kt'),
        STATUS_WIDGET_PROVIDER_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'EdithActionsWidgetProvider.kt'),
        ACTIONS_WIDGET_PROVIDER_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'HomeWidgetModule.kt'),
        HOME_WIDGET_MODULE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'HomeWidgetPackage.kt'),
        HOME_WIDGET_PACKAGE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );

      return modConfig;
    },
  ]);

  return config;
}

module.exports = withHomeWidget;
module.exports.LIGHT_COLORS = LIGHT_COLORS;
module.exports.DARK_COLORS = DARK_COLORS;
module.exports.resources = {
  WIDGET_BG_XML,
  WIDGET_PILL_XML,
  WIDGET_CARD_XML,
  WIDGET_CHIP_XML,
  WIDGET_MIC_BG_XML,
  WIDGET_ORB_BG_XML,
  WIDGET_PROGRESS_XML,
  IC_EDITH_MIC_XML,
  IC_EDITH_REFRESH_XML,
  IC_EDITH_CHAT_XML,
  WIDGET_LAYOUT_XML,
  COMPACT_WIDGET_LAYOUT_XML,
  STATUS_WIDGET_LAYOUT_XML,
  ACTIONS_WIDGET_LAYOUT_XML,
  WIDGET_INFO_XML,
  COMPACT_WIDGET_INFO_XML,
  STATUS_WIDGET_INFO_XML,
  ACTIONS_WIDGET_INFO_XML,
  WIDGET_PROVIDER_KT,
  COMPACT_WIDGET_PROVIDER_KT,
  STATUS_WIDGET_PROVIDER_KT,
  ACTIONS_WIDGET_PROVIDER_KT,
  HOME_WIDGET_MODULE_KT,
  HOME_WIDGET_PACKAGE_KT,
};
