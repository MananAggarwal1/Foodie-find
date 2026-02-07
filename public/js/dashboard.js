document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('searchInput');
    const searchDropdown = document.getElementById('searchDropdown');
    
    if (!searchInput || !searchDropdown) {
        console.error('Search elements not found');
        return;
    }
    
    // Sample restaurant data - replace with actual data from your backend
    const searchData = [
        { id: 'REST001', name: 'Pizza Palace', cuisine: 'Italian', rating: 4.5, location: 'Downtown' },
        { id: 'REST002', name: 'Burger King', cuisine: 'Fast Food', rating: 4.0, location: 'Mall Road' },
        { id: 'REST003', name: 'Sushi Express', cuisine: 'Japanese', rating: 4.7, location: 'City Center' },
        { id: 'REST004', name: 'Curry House', cuisine: 'Indian', rating: 4.3, location: 'Market Street' },
        { id: 'REST005', name: 'Pasta Palace', cuisine: 'Italian', rating: 4.2, location: 'Riverside' },
    ];
    
    // Function to filter restaurants by name
    function filterResults(query) {
        if (!query) return [];
        
        const lowerQuery = query.toLowerCase().trim();
        return searchData.filter(restaurant => 
            restaurant.name.toLowerCase().includes(lowerQuery)
        );
    }
    
    // Function to render search results
    function renderResults(results) {
        if (!results || results.length === 0) {
            return '<div style="padding: 1rem; color: #666; text-align: center;">No restaurants found</div>';
        }
        
        return results.map(restaurant => {
            return `
                <div class="search-result-item" data-type="restaurant" data-id="${restaurant.id}" 
                     style="padding: 1rem; cursor: pointer; transition: background-color 0.2s; 
                            border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; 
                            align-items: center; background: white;">
                    <div>
                        <div style="font-weight: 500; font-size: 1rem; margin-bottom: 4px;">
                            ${restaurant.name}
                        </div>
                        <div style="display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: #686b78;">
                            <span>${restaurant.cuisine}</span>
                            <span>•</span>
                            <span>${restaurant.rating} ★</span>
                            <span>•</span>
                            <span>${restaurant.location}</span>
                        </div>
                    </div>
                    <span style="color: #fc8019; font-weight: 500;">View →</span>
                </div>
            `;
            }
            return '';
        }).join('');
    }
    
    // Handle search input
    searchInput.addEventListener('input', function(e) {
        const query = e.target.value.trim();
        
        if (query.length < 2) {
            searchDropdown.style.display = 'none';
            return;
        }
        
        const results = filterResults(query);
        searchDropdown.innerHTML = renderResults(results);
        searchDropdown.style.display = results.length > 0 ? 'block' : 'none';
    });
    
    // Handle click outside to close dropdown
    document.addEventListener('click', function(e) {
        if (!searchInput.contains(e.target) && !searchDropdown.contains(e.target)) {
            searchDropdown.style.display = 'none';
        }
    });
    
    // Handle search result click
    searchDropdown.addEventListener('click', function(e) {
        const resultItem = e.target.closest('.search-result-item');
        if (!resultItem) return;
        
        const type = resultItem.dataset.type;
        const id = resultItem.dataset.id;
        
        if (type === 'order') {
            // Navigate to order details
            window.location.href = `/track-order/${id}`;
        } else if (type === 'restaurant') {
            // Navigate to restaurant page
            window.location.href = `/restaurant/${id}`;
        }
    });
    
    // Handle keyboard navigation
    searchInput.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            searchDropdown.style.display = 'none';
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const items = searchDropdown.querySelectorAll('.search-result-item');
            if (items.length === 0) return;
            
            let currentIndex = -1;
            items.forEach((item, index) => {
                if (item === document.activeElement) {
                    currentIndex = index;
                }
            });
            
            if (e.key === 'ArrowDown') {
                const nextIndex = (currentIndex + 1) % items.length;
                items[nextIndex].focus();
            } else if (e.key === 'ArrowUp') {
                const prevIndex = (currentIndex - 1 + items.length) % items.length;
                items[prevIndex].focus();
            }
        } else if (e.key === 'Enter') {
            const firstItem = searchDropdown.querySelector('.search-result-item');
            if (firstItem) {
                firstItem.click();
            }
        }
    });
});
