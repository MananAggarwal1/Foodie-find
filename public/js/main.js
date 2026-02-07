document.addEventListener('DOMContentLoaded', () => {

    // --- Cart Management ---
    const handleAddToCart = async (e) => {
        const button = e.target;
        const itemId = button.dataset.itemId;
        const restaurantId = button.dataset.restaurantId;
        const menuItemAction = button.closest('.menu-item-action');

        try {
            const response = await fetch('/api/cart/add', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ itemId, restaurantId }),
            });

            const result = await response.json();

            if (response.status === 409) { // Conflict - needs confirmation
                if (confirm(result.message)) {
                    // User confirmed, clear cart and add item
                    const clearResponse = await fetch('/api/cart/clear-and-add', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ itemId, restaurantId }),
                    });
                    const clearResult = await clearResponse.json();
                    updateCartUI(clearResult.cart);
                    
                    // Update the button to quantity control
                    if (menuItemAction && clearResult.cart.items[itemId]) {
                        updateMenuItemUI(menuItemAction, itemId, clearResult.cart.items[itemId].quantity);
                    }
                }
            } else if (response.ok) {
                updateCartUI(result.cart);
                
                // Update the button to quantity control
                if (menuItemAction && result.cart.items[itemId]) {
                    updateMenuItemUI(menuItemAction, itemId, result.cart.items[itemId].quantity);
                }
            } else {
                console.error(`Error: ${result.error || 'Could not add item to cart.'}`);
            }
        } catch (error) {
            console.error('Failed to add item to cart:', error);
            alert('An error occurred. Please try again.');
        }
    };
    
    const handleUpdateCart = async (e) => {
        const button = e.target;
        const itemId = button.dataset.itemId;
        const change = parseInt(button.dataset.change);
        const menuItemAction = button.closest('.menu-item-action');

        try {
            const response = await fetch('/api/cart/update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ itemId, change }),
            });
            
            if(response.ok) {
                const result = await response.json();
                updateCartUI(result.cart);
                
                // Update the menu item UI
                if (menuItemAction) {
                    if (result.cart.items[itemId]) {
                        // Item still in cart, update quantity
                        const quantity = result.cart.items[itemId].quantity;
                        const quantityElement = menuItemAction.querySelector('.quantity');
                        if (quantityElement) {
                            quantityElement.textContent = quantity;
                        }
                    } else {
                        // Item removed from cart, show ADD button
                        const restaurantId = document.querySelector('.menu-header').dataset.restaurantId;
                        // Use a simple one-line format to maintain consistent positioning
                        menuItemAction.innerHTML = `<button class="add-btn" data-item-id="${itemId}" data-restaurant-id="${restaurantId}">ADD</button>`;
                    }
                }
            } else {
                const result = await response.json();
                console.error(`Error: ${result.error || 'Could not update cart.'}`);
            }
        } catch (error) {
            console.error('Failed to update cart:', error);
        }
    };
    
    const updateCartUI = (cart) => {
        const totalItems = Object.values(cart.items).reduce((sum, item) => sum + item.quantity, 0);
        document.querySelectorAll('.cart-item-count').forEach(el => {
            el.textContent = totalItems;
        });
        
        // Add a temporary visual feedback (optional)
        const cartIcon = document.querySelector('.cart-icon');
        if (cartIcon) {
            cartIcon.classList.add('cart-updated');
            setTimeout(() => {
                cartIcon.classList.remove('cart-updated');
            }, 1000);
        }
    };
    
    const updateMenuItemUI = (menuItemAction, itemId, quantity) => {
        const restaurantId = document.querySelector('.menu-header').dataset.restaurantId;
        
        // Create the quantity control UI - keep it simple without extra whitespace
        menuItemAction.innerHTML = `<div class="quantity-control"><button class="quantity-btn" data-item-id="${itemId}" data-change="-1">-</button><span class="quantity">${quantity}</span><button class="quantity-btn" data-item-id="${itemId}" data-change="1">+</button></div>`;
    };

    // --- Dashboard View Switching ---
    const handleDashboardViewSwitch = (e) => {
        e.preventDefault();
        const link = e.target.closest('a');
        if(!link || !link.dataset.view) return;
        
        const viewName = link.dataset.view;

        document.querySelectorAll('.dashboard-sidebar a').forEach(a => a.classList.remove('active'));
        link.classList.add('active');

        document.querySelectorAll('.dashboard-view').forEach(v => v.classList.remove('active'));
        const viewElement = document.getElementById(`${viewName}-view`);
        if(viewElement) {
            viewElement.classList.add('active');
        }
    };

    // --- Event Delegation ---
    document.body.addEventListener('click', (e) => {
        if (e.target.matches('.add-btn')) {
            handleAddToCart(e);
        }
        if (e.target.matches('.quantity-btn')) {
            handleUpdateCart(e);
        }
        if (e.target.closest('.dashboard-sidebar a')) {
            handleDashboardViewSwitch(e);
        }
    });
});

