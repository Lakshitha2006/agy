import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template

app = Flask(__name__)

# BigQuery Release Notes Feed URL
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

@app.route('/')
def index():
    """Serves the main frontend page."""
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    """Fetches and parses the BigQuery release notes XML feed."""
    try:
        # Fetch the XML from Google Cloud Docs
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=10)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        
        # Atom feed namespace
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        feed_title = root.find('atom:title', ns)
        feed_title_text = feed_title.text if feed_title is not None else "BigQuery - Release notes"
        
        feed_updated = root.find('atom:updated', ns)
        feed_updated_text = feed_updated.text if feed_updated is not None else ""
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title_elem = entry.find('atom:title', ns)
            id_elem = entry.find('atom:id', ns)
            updated_elem = entry.find('atom:updated', ns)
            link_elem = entry.find('atom:link', ns)
            content_elem = entry.find('atom:content', ns)
            
            title = title_elem.text if title_elem is not None else "No Date"
            entry_id = id_elem.text if id_elem is not None else ""
            updated = updated_elem.text if updated_elem is not None else ""
            link = link_elem.attrib.get('href') if link_elem is not None else ""
            content = content_elem.text if content_elem is not None else ""
            
            entries.append({
                'id': entry_id,
                'title': title, # Typically the date
                'updated': updated,
                'link': link,
                'content': content
            })
            
        return jsonify({
            'success': True,
            'feed_metadata': {
                'title': feed_title_text,
                'updated': feed_updated_text
            },
            'entries': entries
        })
        
    except requests.RequestException as e:
        return jsonify({
            'success': False,
            'error': f"Failed to fetch feed from source: {str(e)}"
        }), 502
    except ET.ParseError as e:
        return jsonify({
            'success': False,
            'error': f"Failed to parse release notes feed XML: {str(e)}"
        }), 500
    except Exception as e:
        return jsonify({
            'success': False,
            'error': f"An unexpected error occurred: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
